//! Reading the user's files and saving results next to them, never over them.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

/// Where a result was written, and whether we had to fall back to another folder.
#[derive(Debug, Clone, serde::Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Saved {
    pub path: String,
    pub fell_back: bool,
}

/// `<stem> (<what>).<ext>` inside `dir`, numbered so it never names an existing file.
pub fn unique_in(dir: &Path, stem: &str, what: &str, ext: &str) -> PathBuf {
    let ext = ext.trim_start_matches('.').to_lowercase();
    let name = |n: u32| {
        let suffix = match (what.trim(), n) {
            ("", 1) => String::new(),
            ("", n) => format!(" {n}"),
            (w, 1) => format!(" ({w})"),
            (w, n) => format!(" ({w} {n})"),
        };
        format!("{stem}{suffix}.{ext}")
    };
    (1..).map(|n| dir.join(name(n))).find(|p| !p.exists()).expect("an unused name")
}

/// Writes `bytes` beside `input` as `<stem> (<what>).<ext>`. If that folder can't be written,
/// writes into `fallback` instead and says so. Never overwrites anything.
pub fn save_beside(input: &Path, what: &str, ext: &str, bytes: &[u8], fallback: &Path) -> Result<Saved, String> {
    let stem = input.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
    let beside = input.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
    match write_new(&unique_in(beside, stem, what, ext), bytes) {
        Ok(path) => Ok(Saved { path, fell_back: false }),
        Err(first) => {
            fs::create_dir_all(fallback).map_err(|_| format!("Couldn't save the result: {first}"))?;
            write_new(&unique_in(fallback, stem, what, ext), bytes)
                .map(|path| Saved { path, fell_back: true })
                .map_err(|e| format!("Couldn't save the result: {e}"))
        }
    }
}

/// Creates the file only if it doesn't exist yet, so a race can never overwrite someone's file.
fn write_new(path: &Path, bytes: &[u8]) -> Result<String, String> {
    let mut f = OpenOptions::new().write(true).create_new(true).open(path).map_err(|e| e.to_string())?;
    if let Err(e) = f.write_all(bytes).and_then(|_| f.sync_all()) {
        let _ = fs::remove_file(path);
        return Err(e.to_string());
    }
    Ok(path.to_string_lossy().into_owned())
}

/// Reserves an empty result file beside `input` (or in `fallback`), for results written in pieces.
pub fn create_beside(input: &Path, what: &str, ext: &str, fallback: &Path) -> Result<Saved, String> {
    save_beside(input, what, ext, &[], fallback)
}

/// Writes `bytes` at `offset` inside an existing file, growing it if needed.
pub fn write_at(path: &Path, offset: u64, bytes: &[u8]) -> Result<(), String> {
    use std::io::{Seek, SeekFrom};
    let mut f = OpenOptions::new().write(true).open(path).map_err(|e| e.to_string())?;
    f.seek(SeekFrom::Start(offset)).map_err(|e| e.to_string())?;
    f.write_all(bytes).map_err(|e| e.to_string())
}

/// Creates `name` inside `base`, or `name 2`, `name 3`… if taken. Returns the new folder.
pub fn new_folder(base: &Path, name: &str) -> Result<PathBuf, String> {
    let clean: String = name.chars().map(|c| if matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') { '-' } else { c }).collect();
    fs::create_dir_all(base).map_err(|e| e.to_string())?;
    for n in 1..1000 {
        let path = base.join(if n == 1 { clean.clone() } else { format!("{clean} {n}") });
        match fs::create_dir(&path) {
            Ok(()) => return Ok(path),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("Couldn't make a new folder".into())
}

/// Saves `bytes` as `file_name` inside `folder` (numbered if taken; any path parts are dropped).
pub fn save_in(folder: &Path, file_name: &str, bytes: &[u8]) -> Result<String, String> {
    let name = Path::new(file_name).file_name().and_then(|n| n.to_str()).unwrap_or("file");
    let p = Path::new(name);
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("bin");
    write_new(&unique_in(folder, stem, "", ext), bytes)
}

/// The folder results go to when the original's folder can't be written.
pub fn fallback_dir() -> PathBuf {
    dirs::download_dir().or_else(dirs::home_dir).unwrap_or_else(std::env::temp_dir)
}

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMeta {
    pub path: String,
    pub name: String,
    pub size: u64,
}

pub fn meta(path: &Path) -> Result<FileMeta, String> {
    let m = fs::metadata(path).map_err(|e| e.to_string())?;
    if !m.is_file() {
        return Err("That's a folder, not a file".into());
    }
    Ok(FileMeta {
        path: path.to_string_lossy().into_owned(),
        name: path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
        size: m.len(),
    })
}

/// Reads `len` bytes from `offset` (fewer at the end of the file). Used to stream big videos.
pub fn read_range(path: &Path, offset: u64, len: u64) -> Result<Vec<u8>, String> {
    use std::io::{Read, Seek, SeekFrom};
    let mut f = fs::File::open(path).map_err(|e| e.to_string())?;
    f.seek(SeekFrom::Start(offset)).map_err(|e| e.to_string())?;
    let mut buf = Vec::with_capacity(len.min(64 << 20) as usize);
    f.take(len).read_to_end(&mut buf).map_err(|e| e.to_string())?;
    Ok(buf)
}

/// Opens the system file manager with `path` selected.
pub fn reveal(path: &Path) -> Result<(), String> {
    use std::process::Command;
    #[cfg(target_os = "macos")]
    let r = Command::new("open").arg("-R").arg(path).spawn();
    #[cfg(target_os = "windows")]
    let r = Command::new("explorer").arg(format!("/select,{}", path.display())).spawn();
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let r = Command::new("xdg-open").arg(path.parent().unwrap_or(path)).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}

/// Opens `path` in the app the system uses for that kind of file.
pub fn open(path: &Path) -> Result<(), String> {
    use std::process::Command;
    #[cfg(target_os = "macos")]
    let r = Command::new("open").arg(path).spawn();
    #[cfg(target_os = "windows")]
    let r = Command::new("explorer").arg(path).spawn();
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let r = Command::new("xdg-open").arg(path).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_the_result_after_the_original() {
        let dir = tempfile::tempdir().unwrap();
        let p = unique_in(dir.path(), "marksheet", "compressed", "PDF");
        assert_eq!(p.file_name().unwrap(), "marksheet (compressed).pdf");
    }

    #[test]
    fn numbers_the_name_when_it_is_taken() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("photo (resized).jpg"), b"x").unwrap();
        fs::write(dir.path().join("photo (resized 2).jpg"), b"x").unwrap();
        let p = unique_in(dir.path(), "photo", "resized", "jpg");
        assert_eq!(p.file_name().unwrap(), "photo (resized 3).jpg");
    }

    #[test]
    fn plain_name_when_there_is_nothing_to_add() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("notes.txt"), b"x").unwrap();
        assert_eq!(unique_in(dir.path(), "notes", "", "txt").file_name().unwrap(), "notes 2.txt");
    }

    #[test]
    fn saves_beside_the_original_and_keeps_it() {
        let dir = tempfile::tempdir().unwrap();
        let input = dir.path().join("scan.final.pdf");
        fs::write(&input, b"original").unwrap();
        let saved = save_beside(&input, "compressed", "pdf", b"smaller", Path::new("/nonexistent")).unwrap();
        assert!(!saved.fell_back);
        assert!(saved.path.ends_with("scan.final (compressed).pdf"));
        assert_eq!(fs::read(&saved.path).unwrap(), b"smaller");
        assert_eq!(fs::read(&input).unwrap(), b"original");
    }

    #[test]
    fn creates_an_empty_result_then_fills_it_in_any_order() {
        let dir = tempfile::tempdir().unwrap();
        let input = dir.path().join("clip.mov");
        fs::write(&input, b"video").unwrap();
        let saved = create_beside(&input, "compressed", "mp4", Path::new("/nonexistent")).unwrap();
        assert!(saved.path.ends_with("clip (compressed).mp4"));
        assert_eq!(fs::read(&saved.path).unwrap(), b"");
        write_at(Path::new(&saved.path), 4, b"5678").unwrap();
        write_at(Path::new(&saved.path), 0, b"1234").unwrap();
        assert_eq!(fs::read(&saved.path).unwrap(), b"12345678");
        // the name is taken now, so the next result gets a new one
        assert!(create_beside(&input, "compressed", "mp4", Path::new("/nonexistent")).unwrap().path.ends_with("clip (compressed 2).mp4"));
    }

    #[test]
    fn makes_a_new_folder_and_never_reuses_one() {
        let base = tempfile::tempdir().unwrap();
        let a = new_folder(base.path(), "NEET form files 2 Dec").unwrap();
        let b = new_folder(base.path(), "NEET form files 2 Dec").unwrap();
        assert_eq!(a.file_name().unwrap(), "NEET form files 2 Dec");
        assert_eq!(b.file_name().unwrap(), "NEET form files 2 Dec 2");
        assert!(a.is_dir() && b.is_dir());
    }

    #[test]
    fn saves_files_in_a_folder_without_overwriting() {
        let base = tempfile::tempdir().unwrap();
        let p1 = save_in(base.path(), "photo.jpg", b"one").unwrap();
        let p2 = save_in(base.path(), "photo.jpg", b"two").unwrap();
        assert!(p1.ends_with("photo.jpg") && p2.ends_with("photo 2.jpg"));
        assert_eq!(fs::read(&p1).unwrap(), b"one");
        // names can't climb out of the folder
        let p3 = save_in(base.path(), "../evil.txt", b"x").unwrap();
        assert_eq!(Path::new(&p3).parent().unwrap(), base.path());
    }

    #[cfg(unix)]
    #[test]
    fn falls_back_when_the_folder_is_read_only() {
        use std::os::unix::fs::PermissionsExt;
        let locked = tempfile::tempdir().unwrap();
        let input = locked.path().join("id.jpg");
        fs::write(&input, b"x").unwrap();
        fs::set_permissions(locked.path(), fs::Permissions::from_mode(0o555)).unwrap();
        let downloads = tempfile::tempdir().unwrap();
        let saved = save_beside(&input, "hidden details", "jpg", b"safe", downloads.path());
        fs::set_permissions(locked.path(), fs::Permissions::from_mode(0o755)).unwrap();
        let saved = saved.unwrap();
        assert!(saved.fell_back);
        assert_eq!(Path::new(&saved.path).parent().unwrap(), downloads.path());
        assert_eq!(fs::read(&saved.path).unwrap(), b"safe");
    }
}
