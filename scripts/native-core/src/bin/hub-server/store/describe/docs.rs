use super::*;

pub(super) fn scripts(dir: &Path) -> Result<Vec<&'static str>, Fail> {
    let mut scripts = Vec::new();
    for name in ["setup.ps1","stop.ps1","uninstall.ps1"] {
        let path = dir.join(name);
        match path.symlink_metadata() {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Ok(m) if crate::archive::file::checked(&path, m.len()).is_some() => scripts.push(name),
            _ => return Err(bad("앱 설치 스크립트 경로를 확인하세요.")),
        }
    }
    Ok(scripts)
}

fn clip(text: &str, max: usize) -> String {
    let mut n = 0;
    text.chars().take_while(|c| { n += c.len_utf16(); n <= max }).collect()
}

pub(super) fn read(dir: &Path, name: &str, limit: usize) -> String {
    let Some(bytes) = disk::read(&dir.join(name), 1024 * 1024) else { return String::new() };
    let text = String::from_utf8_lossy(&bytes);
    crate::redaction::clean(&clip(text.trim_start_matches('\u{feff}'), limit), "")
}

pub(super) fn changes(dir: &Path) -> V {
    let log = read(dir, "CHANGELOG.md", 40000);
    let heading = |line: &str| line.strip_prefix("##").is_some_and(|s| s.starts_with(char::is_whitespace));
    let mut lines = log.lines();
    let Some(title) = lines.find(|s| heading(s) && !s[2..].trim().is_empty()) else { return V::Null };
    let body = lines.take_while(|line| !heading(line)).collect::<Vec<_>>().join("\n");
    json!({"title":clip(title[2..].trim(), 120), "body":clip(body.trim(), 4000)})
}
