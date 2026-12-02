mod files;
mod launch;
mod scan;
mod imaging;

use std::path::Path;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{Emitter, Manager};

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct MetaResult {
    path: String,
    meta: Option<files::FileMeta>,
    error: Option<String>,
}

#[tauri::command]
fn file_meta(paths: Vec<String>) -> Vec<MetaResult> {
    paths
        .into_iter()
        .map(|p| match files::meta(Path::new(&p)) {
            Ok(m) => MetaResult { path: p, meta: Some(m), error: None },
            Err(e) => MetaResult { path: p, meta: None, error: Some(e) },
        })
        .collect()
}

#[tauri::command]
async fn read_file(path: String) -> Result<Response, String> {
    std::fs::read(&path).map(Response::new).map_err(|e| e.to_string())
}

#[tauri::command]
async fn read_range(path: String, offset: u64, len: u64) -> Result<Response, String> {
    files::read_range(Path::new(&path), offset, len).map(Response::new)
}

/// Saves the raw request body beside `x-input` as `<stem> (<x-what>).<x-ext>`.
/// Metadata travels in percent-encoded headers so the bytes can go as a raw body.
#[tauri::command]
async fn save_output(request: Request<'_>) -> Result<files::Saved, String> {
    let header = |k: &str| -> Result<String, String> {
        let v = request.headers().get(k).ok_or_else(|| format!("missing {k}"))?;
        percent_decode(v.to_str().map_err(|e| e.to_string())?)
    };
    let (input, what, ext) = (header("x-input")?, header("x-what")?, header("x-ext")?);
    let InvokeBody::Raw(bytes) = request.body() else { return Err("expected file bytes".into()) };
    files::save_beside(Path::new(&input), &what, &ext, bytes, &files::fallback_dir())
}

/// Result files Hexdrop created this session. Piecewise writes and discards are only allowed
/// into these, so the window can never write over someone's own file.
#[derive(Default)]
struct Outputs(std::sync::Mutex<std::collections::HashSet<std::path::PathBuf>>);

#[tauri::command]
fn create_output(state: tauri::State<Outputs>, input: String, what: String, ext: String) -> Result<files::Saved, String> {
    let saved = files::create_beside(Path::new(&input), &what, &ext, &files::fallback_dir())?;
    state.0.lock().unwrap().insert(saved.path.clone().into());
    Ok(saved)
}

#[tauri::command]
async fn write_output_at(state: tauri::State<'_, Outputs>, request: Request<'_>) -> Result<(), String> {
    let header = |k: &str| -> Result<String, String> {
        let v = request.headers().get(k).ok_or_else(|| format!("missing {k}"))?;
        percent_decode(v.to_str().map_err(|e| e.to_string())?)
    };
    let path = std::path::PathBuf::from(header("x-path")?);
    let offset: u64 = header("x-offset")?.parse().map_err(|_| "bad offset".to_string())?;
    if !state.0.lock().unwrap().contains(&path) {
        return Err("Hexdrop can only write to files it created".into());
    }
    let InvokeBody::Raw(bytes) = request.body() else { return Err("expected file bytes".into()) };
    files::write_at(&path, offset, bytes)
}

/// Deletes a half-written result after a cancel or an error.
#[tauri::command]
fn discard_output(state: tauri::State<Outputs>, path: String) -> Result<(), String> {
    let path = std::path::PathBuf::from(path);
    if !state.0.lock().unwrap().remove(&path) {
        return Err("Hexdrop can only remove files it created".into());
    }
    std::fs::remove_file(&path).map_err(|e| e.to_string())
}

/// Files named when Hexdrop was started (Windows and Linux "Open with" pass them like this).
#[tauri::command]
fn launch_info() -> launch::Launch {
    only_files(launch::parse_args(std::env::args()))
}

fn only_files(mut l: launch::Launch) -> launch::Launch {
    l.paths.retain(|p| Path::new(p).is_file());
    l
}

/// Folders Hexdrop created for exam form packs; files can only be saved into these.
#[derive(Default)]
struct Folders(std::sync::Mutex<std::collections::HashSet<std::path::PathBuf>>);

/// Makes a new folder in Downloads (numbered if the name is taken) for an exam form pack.
#[tauri::command]
fn make_folder(state: tauri::State<Folders>, name: String) -> Result<String, String> {
    let dir = files::new_folder(&files::fallback_dir(), &name)?;
    state.0.lock().unwrap().insert(dir.clone());
    Ok(dir.to_string_lossy().into_owned())
}

/// Saves the raw body as `x-name` inside `x-folder`, a folder made by `make_folder`.
#[tauri::command]
async fn save_in_folder(state: tauri::State<'_, Folders>, request: Request<'_>) -> Result<String, String> {
    let header = |k: &str| -> Result<String, String> {
        let v = request.headers().get(k).ok_or_else(|| format!("missing {k}"))?;
        percent_decode(v.to_str().map_err(|e| e.to_string())?)
    };
    let folder = std::path::PathBuf::from(header("x-folder")?);
    if !state.0.lock().unwrap().contains(&folder) {
        return Err("Hexdrop can only save into folders it made".into());
    }
    let InvokeBody::Raw(bytes) = request.body() else { return Err("expected file bytes".into()) };
    files::save_in(&folder, &header("x-name")?, bytes)
}

#[tauri::command]
fn reveal(path: String) -> Result<(), String> {
    files::reveal(Path::new(&path))
}

#[tauri::command]
fn open_file(path: String) -> Result<(), String> {
    files::open(Path::new(&path))
}

#[tauri::command]
async fn image_info(request: Request<'_>) -> Result<imaging::Info, String> {
    let InvokeBody::Raw(bytes) = request.body() else { return Err("expected image bytes".into()) };
    imaging::info(bytes)
}

/// Runs an image job. The job is JSON in the `x-job` header; the image is the raw body.
/// Replies with the result bytes; size and quality go back in the reply's first 16 bytes
/// (u32 width, u32 height, u32 quality, u32 reserved), little-endian, so nothing is re-encoded.
#[tauri::command]
async fn image_process(request: Request<'_>) -> Result<Response, String> {
    let job: imaging::Job = {
        let v = request.headers().get("x-job").ok_or("missing x-job")?;
        serde_json::from_str(&percent_decode(v.to_str().map_err(|e| e.to_string())?)?).map_err(|e| e.to_string())?
    };
    let InvokeBody::Raw(bytes) = request.body() else { return Err("expected image bytes".into()) };
    let out = imaging::run(bytes, &job)?;
    let mut reply = Vec::with_capacity(out.bytes.len() + 16);
    for n in [out.width, out.height, out.quality, 0] {
        reply.extend_from_slice(&n.to_le_bytes());
    }
    reply.extend_from_slice(&out.bytes);
    Ok(Response::new(reply))
}

/// Straightens and cleans one photographed page. Job JSON in `x-job`, photo as the raw body;
/// replies with a 16-byte header (u32 width, height, 0, 0, little-endian) then the JPEG.
#[tauri::command]
async fn scan_page(request: Request<'_>) -> Result<Response, String> {
    let job: scan::ScanJob = {
        let v = request.headers().get("x-job").ok_or("missing x-job")?;
        serde_json::from_str(&percent_decode(v.to_str().map_err(|e| e.to_string())?)?).map_err(|e| e.to_string())?
    };
    let InvokeBody::Raw(bytes) = request.body() else { return Err("expected image bytes".into()) };
    let page = scan::straighten(bytes, &job)?;
    let mut reply = Vec::with_capacity(page.jpeg.len() + 16);
    for n in [page.width, page.height, 0, 0] {
        reply.extend_from_slice(&n.to_le_bytes());
    }
    reply.extend_from_slice(&page.jpeg);
    Ok(Response::new(reply))
}

fn percent_decode(s: &str) -> Result<String, String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hex = std::str::from_utf8(&b[i + 1..i + 3]).map_err(|e| e.to_string())?;
            out.push(u8::from_str_radix(hex, 16).map_err(|e| e.to_string())?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // a second launch (another right-click, "Open with") hands its files to the open window
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let _ = app.emit("open-files", only_files(launch::parse_args(argv)));
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(Outputs::default())
        .manage(Folders::default())
        .invoke_handler(tauri::generate_handler![
            file_meta,
            read_file,
            read_range,
            save_output,
            create_output,
            write_output_at,
            discard_output,
            launch_info,
            make_folder,
            save_in_folder,
            reveal,
            open_file,
            image_info,
            image_process,
            scan_page,
        ])
        .build(tauri::generate_context!())
        .expect("error while running Hexdrop");
    app.run(|_app, _event| {
        // Finder's "Open With → Hexdrop"
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = _event {
            let paths = urls.iter().filter_map(|u| launch::path_from_url(u.as_str())).collect();
            let _ = _app.emit("open-files", only_files(launch::Launch { action: None, paths }));
        }
    });
}

#[cfg(test)]
mod tests {
    #[test]
    fn decodes_percent_encoded_paths() {
        assert_eq!(super::percent_decode("C%3A%5CUsers%5C%E0%A4%85.pdf").unwrap(), "C:\\Users\\अ.pdf");
        assert_eq!(super::percent_decode("plain").unwrap(), "plain");
        assert_eq!(super::percent_decode("50%25").unwrap(), "50%");
    }
}
