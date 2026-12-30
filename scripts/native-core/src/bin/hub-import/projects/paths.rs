use super::*;
use icu_normalizer::ComposingNormalizerBorrowed;

fn key(path: &str) -> String {
    ComposingNormalizerBorrowed::new_nfc().normalize(path).to_lowercase()
}

fn forbidden(part: &str) -> bool {
    part.is_empty() || part.ends_with(['.', ' ']) ||
        matches!(part, ".git" | ".hub-worktrees" | ".token" | ".env" | ".ssh") || part.starts_with(".env.")
}

pub(super) fn clean(value: &V) -> Result<V> {
    let items = value.as_array().filter(|a| a.len() <= 24).ok_or(Invalid)?;
    let mut unique = serde_json::Map::new();
    for v in items {
        let raw = fields::trim(v.as_str().ok_or(Invalid)?).replace('\\', "/");
        let s = raw.strip_prefix("./").unwrap_or(&raw);
        let path = s.strip_suffix('/').unwrap_or(s);
        let k = key(path);
        if path.encode_utf16().count() > 240 || path.chars().any(|c| c <= '\x1f' || ":*?\"<>|".contains(c))
            || k.split('/').any(forbidden) { return Err(Invalid); }
        unique.insert(k, json!(path));
    }
    Ok(V::Array(unique.into_iter().map(|(_,s)| s).collect()))
}

pub(super) fn covered(parent: &V, child: &V) -> bool {
    let dirs: Vec<_> = parent.as_array().unwrap().iter().map(|v| key(v.as_str().unwrap())).collect();
    child.as_array().unwrap().iter().all(|v| {
        let file = key(v.as_str().unwrap());
        dirs.iter().any(|dir| dir == &file || file.strip_prefix(dir).is_some_and(|s| s.starts_with('/')))
    })
}
