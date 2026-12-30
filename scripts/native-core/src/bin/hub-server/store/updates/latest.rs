use super::*;

fn sha256(value: &str) -> Option<String> {
    (value.len() == 64 && value.bytes().all(|c| c.is_ascii_hexdigit()))
        .then(|| format!("sha256:{}", value.to_ascii_lowercase()))
}

// Release metadata only. Never follow an asset URL, download a package, or execute it.
async fn resolve(entry: &V) -> Option<(String,String)> {
    if !entry["local"].is_null() { return None; }
    if let Some(digest) = sha256(text(&entry["sha256"])) {
        let tag = entry["ref"].as_str().filter(|s| !s.is_empty()).unwrap_or(text(&entry["version"]));
        return Some((digest, tag.to_owned()));
    }
    package::github::latest(entry).await
}

pub(super) async fn fetch(entry: V) -> (String,Option<(String,String)>) {
    (text(&entry["key"]).to_owned(), resolve(&entry).await)
}
