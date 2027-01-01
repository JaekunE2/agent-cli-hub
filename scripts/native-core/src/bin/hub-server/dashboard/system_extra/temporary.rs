use super::*;
use crate::history::files::plain;
use sha2::{Digest, Sha256};
mod snapshot;
#[cfg(test)]
mod tests;

pub(super) fn directory(path: &Path) -> bool {
    path.ancestors().all(|p| plain(p).is_some_and(|m| m.is_dir()))
}

pub(super) fn protected(path: &Path) -> bool {
    let Some(s) = path.file_name().and_then(|v| v.to_str()) else { return true };
    let name = s.to_ascii_lowercase();
    name.starts_with('.') || ["token","secret","auth","key","password","credential","lock",
        "account","session","upload","backup","profile","cookie","vault","target","config",
        ".pem",".crt",".pfx",".env",".kdbx","id_rsa","id_ed25519"].iter().any(|part| name.contains(part))
}

fn resolve(base: &Path, rel: &str) -> Option<PathBuf> {
    let name = rel.strip_prefix("dist/").unwrap_or(rel);
    let (kind, id) = name.split_once('-').filter(|(k,_)| *k != "hub")
        .or_else(|| name.strip_prefix("hub-fast-").map(|id| ("hub-fast",id)))?;
    if !(matches!(kind, "hub-fast" | "scratch") || kind == "build" && rel.starts_with("dist/"))
        || id.len() != 32 || !id.bytes().all(|b| b.is_ascii_hexdigit()) { return None }
    let root = base.join(rel);
    directory(&root).then_some(root)
}

pub(super) fn fingerprint(base: &Path, rel: &str) -> Option<String> {
    snapshot::read(&resolve(base, rel)?, rel).map(|plan| plan.digest)
}

fn remove(base: &Path, body: &Value) -> Option<Value> {
    static LOCK: Mutex<()> = Mutex::new(());
    let _guard = LOCK.lock().ok()?;
    if body["confirm"] != true { return None }
    let rel = body["path"].as_str()?;
    let plan = snapshot::read(&resolve(base, rel)?, rel)?;
    if body["fingerprint"] != plan.digest { return None }
    plan.apply()
}

pub(super) async fn cleanup(headers: HeaderMap, Json(body): Json<Value>) -> Reply {
    if let Err(reply) = require_local(&headers) { return reply }
    let result = tokio::task::spawn_blocking(move || {
        remove(&std::env::current_dir().ok()?, &body)
    }).await.ok().flatten();
    match result {
        Some(value) => (StatusCode::OK, Json(value)),
        None => (StatusCode::CONFLICT, Json(json!({
            "error":"정리 조건이 달라졌거나 사용 중인 파일이 있습니다. 남은 파일을 다시 점검하세요."
        }))),
    }
}
