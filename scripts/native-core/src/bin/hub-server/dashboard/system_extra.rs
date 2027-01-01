use crate::{Hub, sessions};
use axum::{
    Json, Router,
    extract::{Query, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
};
use reqwest::Url;
use serde_json::{Map, Value, json};
use std::{
    collections::HashMap,
    fs,
    io::Write,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{LazyLock, Mutex},
    time::{Duration, SystemTime},
};
use tempfile::NamedTempFile;
use crate::history::files::plain;
mod temporary;

type Reply = (StatusCode, Json<Value>);

const ERR_LOCAL: &str = "허브 PC에서만 사용할 수 있습니다.";
const ERR_INVALID_URL: &str = "http:// 또는 https:// 주소만 열 수 있습니다.";
const ERR_EMPTY_NOTICE: &str = "공지 내용이 비어 있습니다";
const NOTICE_HEADER: &str = "# 허브 공지\n\n";

static NOTICE_LOCK: LazyLock<Mutex<()>> = LazyLock::new(|| Mutex::new(()));
static CONFIG_LOCK: LazyLock<Mutex<()>> = LazyLock::new(|| Mutex::new(()));

pub(crate) fn router() -> Router<Hub> {
    Router::new()
        .route("/api/open-url", post(open_url))
        .route("/api/notices", get(get_notices))
        .route("/api/notice", post(post_notice))
        .route("/api/lang", get(get_lang).post(set_lang))
        .route("/api/system/memory", get(system_memory))
        .route("/api/system/storage", get(system_storage))
        .route("/api/system/storage/cleanup", post(system_storage_cleanup))
        .route("/api/system/storage/temp", post(temporary::cleanup))
}

fn require_local(headers: &HeaderMap) -> Result<(), Reply> {
    if sessions::local(headers) {
        Ok(())
    } else {
        Err((StatusCode::FORBIDDEN, Json(json!({ "error": ERR_LOCAL }))))
    }
}

fn validate_open_url(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    let parsed = Url::parse(trimmed).map_err(|_| ERR_INVALID_URL)?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(ERR_INVALID_URL);
    }
    Ok(parsed.to_string())
}

fn launch_browser(href: &str) -> std::io::Result<()> {
    #[cfg(windows)]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        let mut c = Command::new("rundll32.exe");
        c.args(["url.dll,FileProtocolHandler", href]);
        c.creation_flags(0x0800_0000);
        c
    };
    #[cfg(target_os = "macos")]
    let mut cmd = {
        let mut c = Command::new("open");
        c.arg(href);
        c
    };
    #[cfg(all(not(windows), not(target_os = "macos")))]
    let mut cmd = {
        let mut c = Command::new("xdg-open");
        c.arg(href);
        c
    };
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    Ok(())
}

async fn open_url(headers: HeaderMap, Json(b): Json<Value>) -> Reply {
    if let Err(reply) = require_local(&headers) {
        return reply;
    }
    let raw = b.get("url").and_then(Value::as_str).unwrap_or("");
    let href = match validate_open_url(raw) {
        Ok(u) => u,
        Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "error": msg }))),
    };
    let dry_run = b.get("dryRun").and_then(Value::as_bool).unwrap_or(false);
    if !dry_run {
        let target = href.clone();
        let res = tokio::task::spawn_blocking(move || launch_browser(&target)).await;
        match res {
            Ok(Ok(())) => {}
            Ok(Err(e)) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "error": e.to_string() })),
                );
            }
            Err(e) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "error": e.to_string() })),
                );
            }
        }
    }
    (StatusCode::OK, Json(json!({ "ok": true, "url": href })))
}

fn parse_notices(content: &str, n: usize) -> Vec<String> {
    let normalized = content.replace("\r\n", "\n");
    let mut entries: Vec<String> = Vec::new();
    let mut current: Option<String> = None;
    for line in normalized.split('\n') {
        if line.starts_with("- [") {
            if let Some(prev) = current.take() {
                entries.push(prev.trim().to_owned());
            }
            current = Some(line.to_owned());
        } else if let Some(ref mut cur) = current {
            cur.push('\n');
            cur.push_str(line);
        }
    }
    if let Some(last) = current {
        entries.push(last.trim().to_owned());
    }
    let keep = n.clamp(1, 100);
    if entries.len() > keep {
        entries.drain(..entries.len() - keep);
    }
    entries
}

fn read_notices_from(path: &Path, n: usize) -> Vec<String> {
    match fs::read_to_string(path) {
        Ok(content) => parse_notices(&content, n),
        Err(_) => Vec::new(),
    }
}

fn format_notice_stamp() -> String {
    if let Some(now) = crate::local_time::now() {
        now.format("%Y-%m-%d %H:%M").to_string()
    } else {
        chrono::Utc::now().format("%Y-%m-%d %H:%M").to_string()
    }
}

fn append_notice_to(path: &Path, text: &str) -> std::io::Result<()> {
    let _guard = NOTICE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
        fs::create_dir_all(parent)?;
    }
    if !path.exists() {
        fs::write(path, NOTICE_HEADER)?;
    }
    let stamp = format_notice_stamp();
    let single_line = text
        .split('\n')
        .map(|s| s.trim_end_matches('\r'))
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    let mut file = fs::OpenOptions::new().create(true).append(true).open(path)?;
    writeln!(file, "- [{stamp}] {single_line}")?;
    Ok(())
}

async fn get_notices(headers: HeaderMap, Query(q): Query<HashMap<String, String>>) -> Reply {
    if let Err(reply) = require_local(&headers) {
        return reply;
    }
    let n = q
        .get("n")
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(20)
        .clamp(1, 100);
    let notices = tokio::task::spawn_blocking(move || {
        read_notices_from(Path::new("data/notices.md"), n)
    })
    .await
    .unwrap_or_default();
    (StatusCode::OK, Json(json!({ "notices": notices })))
}

async fn post_notice(headers: HeaderMap, Json(b): Json<Value>) -> Reply {
    if let Err(reply) = require_local(&headers) {
        return reply;
    }
    let raw = b.get("text").and_then(Value::as_str).unwrap_or("").trim();
    if raw.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": ERR_EMPTY_NOTICE })),
        );
    }
    let text: String = raw.chars().take(2000).collect();
    let board_only = b.get("boardOnly").and_then(Value::as_bool).unwrap_or(false);
    let text_for_write = text.clone();
    let res = tokio::task::spawn_blocking(move || {
        append_notice_to(Path::new("data/notices.md"), &text_for_write)
    })
    .await;
    match res {
        Ok(Ok(())) => {}
        Ok(Err(e)) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": e.to_string() })),
            );
        }
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": e.to_string() })),
            );
        }
    }
    if board_only {
        (
            StatusCode::OK,
            Json(json!({ "ok": true, "boardOnly": true, "text": text })),
        )
    } else {
        (
            StatusCode::OK,
            Json(json!({ "ok": true, "boardOnly": false, "delivered": 0, "text": text })),
        )
    }
}

fn read_lang_from(path: &Path) -> &'static str {
    let Ok(raw) = fs::read_to_string(path) else {
        return "ko";
    };
    let Ok(val) = serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')) else {
        return "ko";
    };
    match val.get("lang").and_then(Value::as_str) {
        Some("en") => "en",
        _ => "ko",
    }
}

fn write_lang_to(path: &Path, lang: &str) -> std::io::Result<()> {
    let _guard = CONFIG_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut map = match fs::read_to_string(path) {
        Ok(raw) => serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}'))
            .ok()
            .and_then(|v| v.as_object().cloned())
            .unwrap_or_default(),
        Err(_) => Map::new(),
    };
    map.insert("lang".to_owned(), Value::String(lang.to_owned()));
    let mut serialized = serde_json::to_string_pretty(&Value::Object(map))
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
    serialized.push('\n');

    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let mut tmp = NamedTempFile::new_in(parent)?;
    tmp.write_all(serialized.as_bytes())?;
    tmp.flush()?;
    tmp.persist(path).map_err(|e| e.error)?;
    Ok(())
}

async fn get_lang(headers: HeaderMap) -> Reply {
    if let Err(reply) = require_local(&headers) {
        return reply;
    }
    let lang = tokio::task::spawn_blocking(|| read_lang_from(Path::new("config.json")))
        .await
        .unwrap_or("ko");
    (StatusCode::OK, Json(json!({ "lang": lang })))
}

async fn set_lang(headers: HeaderMap, Json(b): Json<Value>) -> Reply {
    if let Err(reply) = require_local(&headers) {
        return reply;
    }
    let Some(lang) = b
        .get("lang")
        .and_then(Value::as_str)
        .filter(|s| matches!(*s, "en" | "ko"))
        .map(str::to_owned)
    else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "lang은 'ko' 또는 'en'이어야 합니다." })),
        );
    };
    let lang_for_write = lang.clone();
    let res = tokio::task::spawn_blocking(move || {
        write_lang_to(Path::new("config.json"), &lang_for_write)
    })
    .await;
    match res {
        Ok(Ok(())) => (StatusCode::OK, Json(json!({ "ok": true, "lang": lang }))),
        Ok(Err(e)) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": e.to_string() })),
        ),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": e.to_string() })),
        ),
    }
}

#[cfg(windows)]
fn process_rss_bytes() -> u64 {
    use std::mem::size_of;
    use windows_sys::Win32::System::{
        ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS},
        Threading::GetCurrentProcess,
    };
    let mut mem = PROCESS_MEMORY_COUNTERS::default();
    let cb = size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
    let ok = unsafe { K32GetProcessMemoryInfo(GetCurrentProcess(), &mut mem, cb) };
    if ok != 0 { mem.WorkingSetSize as u64 } else { 0 }
}

#[cfg(not(windows))]
fn process_rss_bytes() -> u64 {
    0
}

async fn system_memory(State(h): State<Hub>, headers: HeaderMap) -> Reply {
    if let Err(reply) = require_local(&headers) {
        return reply;
    }
    let (rss_bytes, total_ram, used_ram) = tokio::task::spawn_blocking(|| {
        let rss = process_rss_bytes();
        let (total, used) = sessions::metrics::memory().unwrap_or((0, 0));
        (rss, total, used)
    })
    .await
    .unwrap_or((0, 0, 0));
    let free_ram = total_ram.saturating_sub(used_ram);
    let rss_mb = ((rss_bytes as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0;
    let live_terms = match h.host.display(&h.auth.token).await {
        Ok((terms, _)) => terms.iter().filter(|t| t["exited"].is_null()).count(),
        Err(_) => 0,
    };
    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "processRssBytes": rss_bytes,
            "totalRamBytes": total_ram,
            "freeRamBytes": free_ram,
            "usedRamBytes": used_ram,
            "rssMB": rss_mb,
            "liveTerms": live_terms,
        })),
    )
}

#[derive(Default)]
struct DirUsage {
    bytes: u64,
    files: u64,
}

fn scan_dir(dir: &Path) -> DirUsage {
    let mut usage = DirUsage::default();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(cur) = stack.pop() {
        if !temporary::directory(&cur) { continue }
        let Ok(entries) = fs::read_dir(&cur) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Some(meta) = plain(&path) else {
                continue;
            };
            if meta.is_dir() {
                stack.push(path);
            } else if meta.is_file() {
                usage.bytes = usage.bytes.saturating_add(meta.len());
                usage.files = usage.files.saturating_add(1);
            }
        }
    }
    usage
}

fn storage_targets(base: &Path) -> Vec<(&'static str, PathBuf)> {
    let data = base.join("data");
    vec![
        ("uploads", base.join("uploads")),
        ("agy-logs", data.join("agy-logs")),
        ("code-history", data.join("code-history")),
        ("office-cache", data.join(".office-cache")),
        ("preview-cache", data.join("preview-cache")),
        ("preview-videos", data.join("preview-videos")),
        ("terminal-receipts", data.join("terminal-receipts")),
    ]
}

fn audit_stale_temp_caches(base: &Path) -> Vec<Value> {
    let scan_specs: [(PathBuf, &str, &[&str]); 2] = [
        (base.join("dist"), "dist", &["build-", "hub-fast-", "scratch-"]),
        (base.to_path_buf(), "", &["hub-fast-", "scratch-"]),
    ];
    let mut stale = Vec::new();
    for (parent, prefix, patterns) in scan_specs {
        if !temporary::directory(&parent) { continue }
        let Ok(entries) = fs::read_dir(&parent) else {
            continue;
        };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if !patterns.iter().any(|pat| name.starts_with(pat)) {
                continue;
            }
            let path = entry.path();
            let Some(meta) = plain(&path) else { continue };
            let is_dir = meta.is_dir();
            let usage = if is_dir {
                scan_dir(&path)
            } else if meta.is_file() {
                DirUsage {
                    bytes: meta.len(),
                    files: 1,
                }
            } else {
                continue;
            };
            let rel = if prefix.is_empty() {
                name.clone()
            } else {
                format!("{prefix}/{name}")
            };
            stale.push(json!({
                "name": name,
                "path": rel,
                "fingerprint": temporary::fingerprint(base, &rel),
                "bytes": usage.bytes,
                "files": usage.files,
                "isDir": is_dir,
                "warning": format!("잔여 임시 캐시/빌드 항목({rel})이 감지되었습니다. 자동 삭제하지 않았으므로 확인 후 정리하세요."),
            }));
        }
    }
    stale.sort_by(|a, b| a["path"].as_str().cmp(&b["path"].as_str()));
    stale
}

fn build_security_guidance(stale_entries: &[Value]) -> Value {
    let mut warnings = Vec::new();
    if !stale_entries.is_empty() {
        warnings.push(format!(
            "잔여 임시 캐시·빌드 폴더 {}건이 감지되었습니다. 자동 삭제하지 않았으므로 작업 종료 여부를 확인한 뒤 정리하세요.",
            stale_entries.len()
        ));
    }
    json!({
        "autoDelete": false,
        "readOnlyAudit": true,
        "principles": [
            "토큰(.token)·API 키·인증 파일은 캐시 정리 대상에서 제외합니다.",
            "빌드 캐시는 dist/native-target 및 HUB_DESKTOP_TARGET 경로를 재사용합니다.",
            "7일 이상 변경이 없는 빌드 임시 파일만 확인 후 정리할 수 있습니다. 링크·사용자 파일·큰 폴더는 제외합니다.",
        ],
        "warnings": warnings,
        "staleTempCount": stale_entries.len(),
    })
}

fn scan_storage_at(base: &Path) -> Value {
    let data_dir = base.join("data");
    let mut items = Vec::new();
    let mut caches = Map::new();
    for (id, dir) in storage_targets(base) {
        let usage = scan_dir(&dir);
        items.push(json!({
            "id": id,
            "bytes": usage.bytes,
            "files": usage.files,
        }));
        caches.insert(
            id.to_owned(),
            json!({
                "bytes": usage.bytes,
                "files": usage.files,
            }),
        );
    }
    let stale_temp_caches = audit_stale_temp_caches(base);
    let security_guidance = build_security_guidance(&stale_temp_caches);
    json!({
        "ok": true,
        "dataDir": data_dir.to_string_lossy().into_owned(),
        "items": items,
        "caches": Value::Object(caches),
        "staleTempCaches": stale_temp_caches,
        "securityGuidance": security_guidance,
    })
}

fn cleanup_storage_at(base: &Path, days: u64, dry_run: bool) -> Value {
    let data = base.join("data");
    let targets = [
        ("office-cache", data.join(".office-cache")),
        ("preview-cache", data.join("preview-cache")),
        ("preview-videos", data.join("preview-videos")),
    ];
    let cutoff = if days > 0 {
        SystemTime::now().checked_sub(Duration::from_secs(days.saturating_mul(86_400)))
    } else {
        None
    };

    let mut removed_files: u64 = 0;
    let mut freed_bytes: u64 = 0;
    for (_, dir) in &targets {
        if !temporary::directory(dir) { continue }
        let Ok(entries) = fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Some(meta) = plain(&path) else {
                continue;
            };
            if !meta.is_file() || temporary::protected(&path) {
                continue;
            }
            let expired = match cutoff {
                Some(limit) => meta.modified().map(|m| m < limit).unwrap_or(false),
                None => true,
            };
            if expired {
                let len = meta.len();
                if dry_run || (temporary::directory(dir) && fs::remove_file(&path).is_ok()) {
                    removed_files = removed_files.saturating_add(1);
                    freed_bytes = freed_bytes.saturating_add(len);
                }
            }
        }
    }

    json!({
        "ok": true,
        "dryRun": dry_run,
        "days": days,
        "targets": ["office-cache", "preview-cache", "preview-videos"],
        "removedFiles": removed_files,
        "freedBytes": freed_bytes,
    })
}

async fn system_storage(headers: HeaderMap) -> Reply {
    if let Err(reply) = require_local(&headers) {
        return reply;
    }
    let payload = tokio::task::spawn_blocking(|| {
        let base = std::env::current_dir().ok()?;
        Some(scan_storage_at(&base))
    })
    .await
    .ok().flatten();
    storage_reply(payload)
}

async fn system_storage_cleanup(headers: HeaderMap, Json(b): Json<Value>) -> Reply {
    if let Err(reply) = require_local(&headers) {
        return reply;
    }
    let days = b
        .get("days")
        .and_then(Value::as_i64)
        .filter(|d| *d >= 0)
        .map(|d| d.min(365) as u64)
        .unwrap_or(30);
    let dry_run = b.get("dryRun").and_then(Value::as_bool).unwrap_or(true);
    let payload = tokio::task::spawn_blocking(move || {
        let base = std::env::current_dir().ok()?;
        Some(cleanup_storage_at(&base, days, dry_run))
    })
    .await.ok().flatten();
    storage_reply(payload)
}

fn storage_reply(payload: Option<Value>) -> Reply {
    match payload {
        Some(value) => (StatusCode::OK, Json(value)),
        None => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({"error":"저장소를 확인할 수 없습니다."}))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_url_accepts_http_and_https_only() {
        assert_eq!(
            validate_open_url("  https://example.com/path?q=1  ").unwrap(),
            "https://example.com/path?q=1"
        );
        assert_eq!(
            validate_open_url("http://127.0.0.1:7777").unwrap(),
            "http://127.0.0.1:7777/"
        );
        assert!(validate_open_url("file:///C:/Windows/System32").is_err());
        assert!(validate_open_url("javascript:alert(1)").is_err());
        assert!(validate_open_url("not a url").is_err());
        assert!(validate_open_url("").is_err());
    }

    #[test]
    fn notices_read_write_and_clamp() {
        let tmp = tempfile::tempdir().unwrap();
        let notice_path = tmp.path().join("data").join("notices.md");
        assert!(read_notices_from(&notice_path, 20).is_empty());

        append_notice_to(&notice_path, "첫 번째\n공지").unwrap();
        append_notice_to(&notice_path, "두 번째 공지").unwrap();
        append_notice_to(&notice_path, "세 번째 공지").unwrap();

        let all = read_notices_from(&notice_path, 20);
        assert_eq!(all.len(), 3);
        assert!(all[0].starts_with("- ["));
        assert!(all[0].ends_with("첫 번째 공지"));
        assert!(all[2].ends_with("세 번째 공지"));

        let last_two = read_notices_from(&notice_path, 2);
        assert_eq!(last_two.len(), 2);
        assert!(last_two[0].ends_with("두 번째 공지"));
        assert!(last_two[1].ends_with("세 번째 공지"));
    }

    #[test]
    fn storage_scan_and_cleanup_counts_bytes_and_files() {
        let tmp = tempfile::tempdir().unwrap();
        let base = tmp.path();
        let office_cache = base.join("data").join(".office-cache");
        let uploads = base.join("uploads");
        fs::create_dir_all(&office_cache).unwrap();
        fs::create_dir_all(&uploads).unwrap();
        fs::write(office_cache.join("a.bin"), b"hello").unwrap();
        fs::write(office_cache.join("b.bin"), b"world!").unwrap();
        fs::write(uploads.join("u.txt"), b"1234").unwrap();

        let scanned = scan_storage_at(base);
        assert_eq!(scanned["ok"], true);
        assert_eq!(scanned["caches"]["office-cache"]["bytes"], 11);
        assert_eq!(scanned["caches"]["office-cache"]["files"], 2);
        assert_eq!(scanned["caches"]["uploads"]["bytes"], 4);
        assert_eq!(scanned["caches"]["uploads"]["files"], 1);

        let dry = cleanup_storage_at(base, 0, true);
        assert_eq!(dry["dryRun"], true);
        assert_eq!(dry["removedFiles"], 2);
        assert_eq!(dry["freedBytes"], 11);
        assert!(office_cache.join("a.bin").exists());

        let real = cleanup_storage_at(base, 0, false);
        assert_eq!(real["dryRun"], false);
        assert_eq!(real["removedFiles"], 2);
        assert_eq!(real["freedBytes"], 11);
        assert!(!office_cache.join("a.bin").exists());
        assert!(uploads.join("u.txt").exists());
    }

    #[test]
    fn storage_scan_audits_stale_temp_caches_non_destructively() {
        let tmp = tempfile::tempdir().unwrap();
        let base = tmp.path();
        let stale_build = base.join("dist").join("build-old");
        let stale_fast = base.join("hub-fast-123");
        let stale_scratch = base.join("scratch-tmp");
        let normal_dist = base.join("dist").join("native-target");
        fs::create_dir_all(&stale_build).unwrap();
        fs::create_dir_all(&stale_fast).unwrap();
        fs::create_dir_all(&stale_scratch).unwrap();
        fs::create_dir_all(&normal_dist).unwrap();
        fs::write(stale_build.join("artifact.bin"), b"123456").unwrap();
        fs::write(stale_fast.join("cache.tmp"), b"abc").unwrap();
        fs::write(stale_scratch.join("note.txt"), b"ok").unwrap();
        fs::write(normal_dist.join("keep.bin"), b"keep").unwrap();

        let scanned = scan_storage_at(base);
        let stale = scanned["staleTempCaches"].as_array().unwrap();
        let paths: Vec<_> = stale.iter().map(|e| e["path"].as_str().unwrap()).collect();
        assert_eq!(paths, vec!["dist/build-old", "hub-fast-123", "scratch-tmp"]);
        assert_eq!(scanned["securityGuidance"]["autoDelete"], false);
        assert_eq!(scanned["securityGuidance"]["readOnlyAudit"], true);
        assert_eq!(scanned["securityGuidance"]["staleTempCount"], 3);
        assert!(!scanned["securityGuidance"]["warnings"].as_array().unwrap().is_empty());
        assert!(stale_build.join("artifact.bin").exists());
        assert!(stale_fast.join("cache.tmp").exists());
        assert!(stale_scratch.join("note.txt").exists());
        assert!(normal_dist.join("keep.bin").exists());
    }
}
