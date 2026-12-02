//! What Hexdrop was asked to open: from the command line, the Windows right-click menu
//! (`--action compress "file"`), a second launch, or Finder's "Open With".

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct Launch {
    pub action: Option<String>,
    pub paths: Vec<String>,
}

/// Reads `[--action <id>] [paths…]`, ignoring the program name and other flags (`--hidden`, macOS `-psn_…`).
pub fn parse_args<I: IntoIterator<Item = String>>(args: I) -> Launch {
    let mut it = args.into_iter().skip(1);
    let mut launch = Launch { action: None, paths: vec![] };
    while let Some(a) = it.next() {
        if a == "--action" {
            launch.action = it.next();
        } else if !a.starts_with('-') {
            launch.paths.push(a);
        }
    }
    launch
}

/// Turns `file://` URLs from macOS into paths.
pub fn path_from_url(url: &str) -> Option<String> {
    let rest = url.strip_prefix("file://")?;
    let b = rest.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(std::str::from_utf8(&b[i + 1..i + 3]).ok()?, 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8(out).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(a: &[&str]) -> Vec<String> {
        a.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn reads_paths_after_the_program_name() {
        assert_eq!(parse_args(args(&["hexdrop", "C:\\a.pdf", "b.jpg"])), Launch { action: None, paths: args(&["C:\\a.pdf", "b.jpg"]) });
    }

    #[test]
    fn reads_the_right_click_action() {
        assert_eq!(parse_args(args(&["hexdrop.exe", "--action", "compress", "x.pdf"])), Launch { action: Some("compress".into()), paths: args(&["x.pdf"]) });
    }

    #[test]
    fn ignores_other_flags() {
        assert_eq!(parse_args(args(&["hexdrop", "-psn_0_12345", "--hidden", "y.png"])).paths, args(&["y.png"]));
        assert_eq!(parse_args(args(&["hexdrop", "--action"])), Launch { action: None, paths: vec![] });
    }

    #[test]
    fn turns_finder_urls_into_paths() {
        assert_eq!(path_from_url("file:///Users/me/My%20Docs/scan%201.pdf").as_deref(), Some("/Users/me/My Docs/scan 1.pdf"));
        assert_eq!(path_from_url("https://example.com/a.pdf"), None);
    }
}
