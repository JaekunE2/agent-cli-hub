use super::{Json, StatusCode, V, json};
use axum::response::{IntoResponse, Response};
use sha2::{Digest, Sha256};
use std::{
    fmt::Write as _,
    fs::File,
    io::Read,
    path::{Component, Path, PathBuf},
    sync::OnceLock,
};

static STARTUP_HASH: OnceLock<Option<String>> = OnceLock::new();

fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn sha256_bytes_hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        let _ = write!(&mut out, "{b:02x}");
    }
    out
}

fn sha256_file(path: &Path) -> Option<[u8; 32]> {
    let mut file = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    let mut out = [0u8; 32];
    out.copy_from_slice(digest.as_slice());
    Some(out)
}

fn sha256_file_hex(path: &Path) -> Option<String> {
    sha256_file(path).map(|d| sha256_bytes_hex(&d))
}

fn compute_current_exe_hash() -> Option<String> {
    let exe = std::env::current_exe().ok()?;
    sha256_file_hex(&exe)
}

/// Capture the SHA-256 hash of the running executable once at startup.
pub(crate) fn init_startup_hash() {
    let _ = STARTUP_HASH.get_or_init(compute_current_exe_hash);
}

fn is_restart_pending(running_hash: Option<&str>, disk_hash: Option<&str>) -> bool {
    matches!((running_hash, disk_hash), (Some(r), Some(d)) if !r.is_empty() && !d.is_empty() && r != d)
}

/// Return `(running_hash, disk_hash, restart_pending)` for the current executable.
pub(crate) fn binary_status() -> (Option<String>, Option<String>, bool) {
    let running = STARTUP_HASH.get_or_init(compute_current_exe_hash).clone();
    let disk = compute_current_exe_hash();
    let pending = is_restart_pending(running.as_deref(), disk.as_deref());
    (running, disk, pending)
}

// Coalesce frequent status reads. A manual integrity check always rehashes every file.
pub(super) fn display_status() -> (Option<String>, Option<String>, bool) {
    use std::{sync::Mutex, time::{Duration, Instant}};
    type Status = (Option<String>, Option<String>, bool);
    static CACHE: Mutex<Option<(Instant, Status)>> = Mutex::new(None);
    let Ok(mut cache) = CACHE.lock() else { return binary_status() };
    if let Some((at,status)) = &*cache {
        if at.elapsed() < Duration::from_secs(2) { return status.clone() }
    }
    let status = binary_status();
    *cache = Some((Instant::now(),status.clone()));
    status
}

fn safe_relative_path(raw: &str) -> Option<PathBuf> {
    if raw.is_empty() || raw.contains('\0') {
        return None;
    }
    let normalized = raw.replace('\\', "/");
    if normalized.starts_with('/') {
        return None;
    }
    let mut out = PathBuf::new();
    for part in normalized.split('/') {
        if part.is_empty() || part.contains(':') || part.ends_with([' ', '.']) {
            return None;
        }
        let mut comps = Path::new(part).components();
        match (comps.next(), comps.next()) {
            (Some(Component::Normal(seg)), None) => out.push(seg),
            _ => return None,
        }
    }
    if out.as_os_str().is_empty() {
        return None;
    }
    Some(out)
}

fn parse_digest_32(v: &V) -> Option<[u8; 32]> {
    if let Some(arr) = v.as_array() {
        if arr.len() != 32 {
            return None;
        }
        let mut out = [0u8; 32];
        for (i, item) in arr.iter().enumerate() {
            let n = item.as_u64()?;
            if n > 255 {
                return None;
            }
            out[i] = n as u8;
        }
        return Some(out);
    }
    if let Some(hex) = v.as_str() {
        let s = hex.trim();
        if s.len() != 64 || !s.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        let mut out = [0u8; 32];
        for i in 0..32 {
            out[i] = u8::from_str_radix(&s[i * 2..i * 2 + 2], 16).ok()?;
        }
        return Some(out);
    }
    None
}

fn find_manifest(exe_path: Option<&Path>, cwd: &Path) -> Option<(PathBuf, PathBuf)> {
    if let Some(exe_dir) = exe_path.and_then(Path::parent) {
        // Installed servers must never fall back to the development presence check.
        if exe_dir.file_name().is_some_and(|n| n.eq_ignore_ascii_case("runtime")) {
            let root = exe_dir.parent()?;
            return Some((root.join("integrity.json"), root.to_owned()));
        }
        let direct = exe_dir.join("integrity.json");
        if direct.is_file() {
            return Some((direct, exe_dir.to_path_buf()));
        }
        if let Some(parent) = exe_dir.parent() {
            let parent_manifest = parent.join("integrity.json");
            if parent_manifest.is_file() {
                return Some((parent_manifest, parent.to_path_buf()));
            }
        }
    }
    let cwd_manifest = cwd.join("integrity.json");
    if cwd_manifest.is_file() {
        let payload = cwd.join("payload");
        let root = if payload.is_dir() {
            payload
        } else {
            cwd.to_path_buf()
        };
        return Some((cwd_manifest, root));
    }
    None
}

fn core_binary_names() -> &'static [&'static str] {
    if cfg!(windows) {
        &["hub-server.exe", "ptyhost.exe", "ccd.exe"]
    } else {
        &["hub-server", "ptyhost", "ccd"]
    }
}

fn plain_file(path: &Path) -> bool {
    use crate::history::files::plain;
    plain(path).is_some_and(|m| m.is_file())
        && path.ancestors().skip(1).all(|d| plain(d).is_some_and(|m| m.is_dir()))
}

fn verify_installed(
    manifest_path: &Path,
    runtime: bool,
    payload_root: &Path,
    running_hash: Option<String>,
    disk_hash: Option<String>,
    restart_pending: bool,
) -> V {
    let raw = match plain_file(manifest_path).then(|| std::fs::read_to_string(manifest_path).ok()).flatten() {
        Some(s) => s,
        None => {
            return json!({
                "ok": false,
                "mode": "installed",
                "checked": 0,
                "okCount": 0,
                "missing": ["integrity.json"],
                "modified": [],
                "restartPending": restart_pending,
                "runningHash": running_hash,
                "diskHash": disk_hash,
                "audit": {
                    "checkedAt": now_iso(),
                    "scope": "payload",
                }
            });
        }
    };
    let parsed: V = match serde_json::from_str(raw.trim_start_matches('\u{feff}')) {
        Ok(v) => v,
        Err(_) => {
            return json!({
                "ok": false,
                "mode": "installed",
                "checked": 0,
                "okCount": 0,
                "missing": [],
                "modified": ["integrity.json"],
                "restartPending": restart_pending,
                "runningHash": running_hash,
                "diskHash": disk_hash,
                "audit": {
                    "checkedAt": now_iso(),
                    "scope": "payload",
                }
            });
        }
    };
    let entries = parsed.as_array().map(Vec::as_slice).unwrap_or(&[]);
    let mut checked = 0usize;
    let mut ok_count = 0usize;
    let mut missing = Vec::<String>::new();
    let mut modified = Vec::<String>::new();

    let mut seen = std::collections::HashSet::new();
    if entries.is_empty() {
        modified.push("integrity.json".to_owned());
    }
    for entry in entries {
        let Some(pair) = entry.as_array().filter(|p| p.len() == 2 && p[0].is_string()) else {
            modified.push("integrity.json".to_owned());
            continue;
        };
        let rel_raw = pair[0].as_str().unwrap_or_default();
        let Some(expected) = parse_digest_32(&pair[1]) else {
            checked += 1;
            modified.push(rel_raw.to_owned());
            continue;
        };
        checked += 1;
        let Some(rel_path) = safe_relative_path(rel_raw) else {
            missing.push(rel_raw.to_owned());
            continue;
        };
        if !seen.insert(rel_raw.replace('\\', "/").to_ascii_lowercase()) {
            modified.push("integrity.json".into());
            continue;
        }
        let full = payload_root.join(&rel_path);
        if !plain_file(&full) {
            missing.push(rel_raw.to_owned());
            continue;
        }
        match sha256_file(&full) {
            Some(actual) if actual == expected => ok_count += 1,
            Some(_) => modified.push(rel_raw.to_owned()),
            None => missing.push(rel_raw.to_owned()),
        }
    }

    if runtime && modified.is_empty() && missing.is_empty()
        && ["runtime/hub-server.exe", "runtime/ptyhost.exe", "runtime/ccd.exe",
            "runtime/hub-import.exe", "runtime/ai-usage.exe", "hub/public/index.html"]
            .iter().any(|file| !seen.contains(*file)) {
        modified.push("integrity.json".into());
    }
    let ok = checked > 0 && missing.is_empty() && modified.is_empty();
    json!({
        "ok": ok,
        "mode": "installed",
        "checked": checked,
        "okCount": ok_count,
        "missing": missing,
        "modified": modified,
        "restartPending": restart_pending,
        "runningHash": running_hash,
        "diskHash": disk_hash,
        "audit": {
            "checkedAt": now_iso(),
            "scope": "payload",
        }
    })
}

fn find_hub_index(cwd: &Path, exe_dir: Option<&Path>) -> Option<PathBuf> {
    let mut candidates = Vec::new();
    candidates.push(cwd.join("public").join("index.html"));
    candidates.push(cwd.join("hub").join("public").join("index.html"));
    if let Some(parent) = cwd.parent() {
        candidates.push(parent.join("hub").join("public").join("index.html"));
    }
    if let Some(dir) = exe_dir {
        candidates.push(dir.join("hub").join("public").join("index.html"));
        if let Some(parent) = dir.parent() {
            candidates.push(parent.join("hub").join("public").join("index.html"));
        }
    }
    candidates.into_iter().find(|p| p.is_file())
}

fn verify_dev(
    exe_path: Option<&Path>,
    cwd: &Path,
    running_hash: Option<String>,
    disk_hash: Option<String>,
    restart_pending: bool,
) -> V {
    let exe_dir = exe_path.and_then(Path::parent);
    let mut checked = 0usize;
    let mut ok_count = 0usize;
    let mut missing = Vec::<String>::new();

    if let Some(dir) = exe_dir {
        for name in core_binary_names() {
            checked += 1;
            if dir.join(name).is_file() {
                ok_count += 1;
            } else {
                missing.push((*name).to_owned());
            }
        }
    }

    if find_hub_index(cwd, exe_dir).is_some() {
        checked += 1;
        ok_count += 1;
    } else if cwd.join("hub").is_dir() {
        checked += 1;
        missing.push("hub/public/index.html".to_owned());
    }

    let ok = missing.is_empty();
    json!({
        "ok": ok,
        "mode": "dev",
        "checked": checked,
        "okCount": ok_count,
        "missing": missing,
        "modified": [],
        "restartPending": restart_pending,
        "runningHash": running_hash,
        "diskHash": disk_hash,
        "audit": {
            "checkedAt": now_iso(),
            "scope": "dev-runtime",
        }
    })
}

pub(crate) fn verify_with_hashes(
    exe_path: Option<&Path>,
    cwd: &Path,
    running_hash: Option<String>,
    disk_hash: Option<String>,
) -> V {
    let restart_pending = is_restart_pending(running_hash.as_deref(), disk_hash.as_deref());
    if let Some((manifest, payload_root)) = find_manifest(exe_path, cwd) {
        let runtime = exe_path.and_then(Path::parent).and_then(Path::file_name)
            .is_some_and(|n| n.eq_ignore_ascii_case("runtime"));
        verify_installed(&manifest, runtime, &payload_root, running_hash, disk_hash, restart_pending)
    } else {
        verify_dev(exe_path, cwd, running_hash, disk_hash, restart_pending)
    }
}

/// Handles `GET /api/system/verify-integrity`.
pub async fn handler() -> Response {
    let payload = tokio::task::spawn_blocking(|| {
        let exe_path = std::env::current_exe().ok();
        let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
        let (running_hash, disk_hash, _) = binary_status();
        verify_with_hashes(exe_path.as_deref(), &cwd, running_hash, disk_hash)
    })
    .await
    .unwrap_or_else(|_| {
        json!({
            "ok": false,
            "mode": "dev",
            "checked": 0,
            "okCount": 0,
            "missing": [],
            "modified": [],
            "restartPending": false,
            "runningHash": null,
            "diskHash": null,
            "audit": {
                "checkedAt": now_iso(),
                "scope": "dev-runtime",
            }
        })
    });
    (StatusCode::OK, Json(payload)).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn restart_pending_detection() {
        assert!(!is_restart_pending(Some("aaa"), Some("aaa")));
        assert!(is_restart_pending(Some("aaa"), Some("bbb")));
        assert!(!is_restart_pending(None, Some("bbb")));
        assert!(!is_restart_pending(Some("aaa"), None));
        assert!(!is_restart_pending(None, None));
        assert!(!is_restart_pending(Some(""), Some("bbb")));
    }

    #[test]
    fn verify_installed_manifest_detects_ok_modified_missing_and_traversal() {
        let dir = tempfile::tempdir().expect("tempdir");
        let root = dir.path();
        let runtime = root.join("runtime");
        fs::create_dir_all(&runtime).expect("mkdir runtime");
        let exe = runtime.join("hub-server.exe");
        fs::write(&exe, b"bin").expect("write exe");

        let ok_bytes = b"hello world";
        let ok_hash = sha256_file(&{
            let p = root.join("ok.js");
            fs::write(&p, ok_bytes).expect("write ok");
            p
        })
        .expect("hash ok");

        let mod_path = root.join("changed.js");
        fs::write(&mod_path, b"original").expect("write orig");
        let orig_hash = sha256_file(&mod_path).expect("hash orig");
        fs::write(&mod_path, b"tampered").expect("write tampered");

        let gone_hash = [0x11u8; 32];
        let manifest = json!([
            ["ok.js", ok_hash.to_vec()],
            ["changed.js", orig_hash.to_vec()],
            ["gone.js", gone_hash.to_vec()],
            ["../escape.js", gone_hash.to_vec()],
        ]);
        fs::write(root.join("integrity.json"), manifest.to_string()).expect("write manifest");

        let res = verify_with_hashes(
            Some(&exe),
            root,
            Some("h1".to_owned()),
            Some("h2".to_owned()),
        );
        assert_eq!(res["mode"], "installed");
        assert_eq!(res["ok"], false);
        assert_eq!(res["checked"], 4);
        assert_eq!(res["okCount"], 1);
        assert_eq!(res["missing"], json!(["gone.js", "../escape.js"]));
        assert_eq!(res["modified"], json!(["changed.js"]));
        assert_eq!(res["restartPending"], true);
        assert_eq!(res["runningHash"], "h1");
        assert_eq!(res["diskHash"], "h2");
        assert_eq!(res["audit"]["scope"], "payload");
    }

    #[test]
    fn verify_installed_manifest_all_ok() {
        let dir = tempfile::tempdir().expect("tempdir");
        let root = dir.path();
        let file = root.join("a.js");
        fs::write(&file, b"console.log(1);").expect("write a.js");
        let digest = sha256_file(&file).expect("hash");
        let manifest = json!([["a.js", digest.to_vec()]]);
        fs::write(root.join("integrity.json"), manifest.to_string()).expect("write manifest");

        let res = verify_with_hashes(None, root, Some("same".into()), Some("same".into()));
        assert_eq!(res["mode"], "installed");
        assert_eq!(res["ok"], true);
        assert_eq!(res["checked"], 1);
        assert_eq!(res["okCount"], 1);
        assert_eq!(res["missing"], json!([]));
        assert_eq!(res["modified"], json!([]));
        assert_eq!(res["restartPending"], false);
    }

    #[test]
    fn runtime_requires_a_valid_manifest() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let exe = root.join("runtime/hub-server.exe");
        let check = || verify_with_hashes(Some(&exe), root, None, None);
        assert_eq!(check()["missing"], json!(["integrity.json"]));
        let sample = root.join("a.js");
        fs::write(&sample, b"sample").unwrap();
        let entry = json!(["a.js",sha256_file(&sample).unwrap().to_vec()]);
        for manifest in [json!([entry]), json!([entry,entry])] {
            fs::write(root.join("integrity.json"),manifest.to_string()).unwrap();
            assert_eq!(check()["ok"],false);
        }
        assert!(safe_relative_path("file.js:stream").is_none());
        for invalid in ["[]", "{}", "[null]", "invalid"] {
            fs::write(root.join("integrity.json"), invalid).unwrap();
            let res = check();
            assert_eq!(res["mode"], "installed");
            assert_eq!(res["ok"], false);
            assert_eq!(res["modified"], json!(["integrity.json"]));
        }
    }

    #[test]
    fn verify_dev_mode_without_manifest() {
        let dir = tempfile::tempdir().expect("tempdir");
        let root = dir.path();
        let bin_dir = root.join("bin");
        fs::create_dir_all(&bin_dir).expect("mkdir bin");
        for name in core_binary_names() {
            fs::write(bin_dir.join(name), b"bin").expect("write bin");
        }
        let html_dir = root.join("hub").join("public");
        fs::create_dir_all(&html_dir).expect("mkdir html");
        fs::write(html_dir.join("index.html"), b"<html></html>").expect("write html");
        let exe = bin_dir.join(core_binary_names()[0]);

        let res = verify_with_hashes(Some(&exe), root, Some("x".into()), Some("x".into()));
        assert_eq!(res["mode"], "dev");
        assert_eq!(res["ok"], true);
        assert_eq!(res["checked"], 4);
        assert_eq!(res["okCount"], 4);
        assert_eq!(res["missing"], json!([]));
        assert_eq!(res["modified"], json!([]));
        assert_eq!(res["restartPending"], false);
        assert_eq!(res["audit"]["scope"], "dev-runtime");
    }
}
