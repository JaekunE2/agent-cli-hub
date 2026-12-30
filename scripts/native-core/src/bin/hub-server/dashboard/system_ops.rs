use super::Hub;
use axum::{
    Json, Router,
    extract::State,
    http::{HeaderMap, StatusCode},
    routing::{get, post},
};
use serde::Deserialize;
use serde_json::{Map, Value as V, json};
use std::{
    collections::{HashSet, VecDeque},
    env, fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant, UNIX_EPOCH},
};

type Reply = (StatusCode, Json<V>);

static OPERATOR_LOCK: Mutex<()> = Mutex::new(());

const LOCATE_MAX_DEPTH: usize = 4;
const LOCATE_MAX_VISITED: usize = 5000;
const LOCATE_DIR_MAX_VISITED: usize = 8000;
const LOCATE_DIR_MAX_MATCHES: usize = 5;

pub(crate) fn router() -> Router<Hub> {
    Router::new()
        .route("/api/locate", post(locate))
        .route("/api/locate-dir", post(locate_dir))
        .route("/api/operator", get(operator_get).post(operator_post))
        .route("/api/codex/add", post(codex_add))
        .route("/api/agy/add", post(agy_add))
        .route("/api/admin/reload", post(admin_reload))
        .route("/api/services/tray", post(services_tray))
        .route("/api/shutdown", post(shutdown))
        .route("/api/session/subagent-hook", post(subagent_hook))
}

fn local_only(headers: &HeaderMap) -> Result<(), Reply> {
    if crate::sessions::local(headers) {
        Ok(())
    } else {
        Err((
            StatusCode::FORBIDDEN,
            Json(json!({"error": "허브 PC에서만 사용할 수 있습니다."})),
        ))
    }
}

fn bad_request(msg: &str) -> Reply {
    (StatusCode::BAD_REQUEST, Json(json!({"error": msg})))
}

fn read_config_json(path: &Path) -> V {
    let Ok(raw) = fs::read_to_string(path) else {
        return json!({});
    };
    let clean = raw.trim_start_matches('\u{feff}');
    match serde_json::from_str::<V>(clean) {
        Ok(v) if v.is_object() => v,
        _ => json!({}),
    }
}

fn write_config_atomic(path: &Path, value: &V) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(value).map_err(|e| e.to_string())?;
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let mut tmp = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    tmp.write_all(&bytes).map_err(|e| e.to_string())?;
    tmp.as_file().sync_all().map_err(|e| e.to_string())?;
    tmp.persist(path).map_err(|e| e.error.to_string())?;
    Ok(())
}

fn home_dir() -> Option<PathBuf> {
    env::var_os("USERPROFILE")
        .or_else(|| env::var_os("HOME"))
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
}

fn norm_key(s: &str) -> String {
    if cfg!(windows) {
        s.to_ascii_lowercase()
    } else {
        s.to_owned()
    }
}

fn is_valid_single_name(name: &str) -> bool {
    let trimmed = name.trim();
    !trimmed.is_empty()
        && trimmed != "."
        && trimmed != ".."
        && !trimmed.chars().any(|c| {
            c.is_control() || matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        })
}

fn is_skipped_locate_dir(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "node_modules"
            | ".git"
            | "target"
            | "$recycle.bin"
            | "__pycache__"
            | ".venv"
            | "venv"
            | "site-packages"
    )
}

fn is_skipped_locate_dir_extended(name: &str) -> bool {
    is_skipped_locate_dir(name)
        || matches!(
            name.to_ascii_lowercase().as_str(),
            "system volume information"
                | "windows"
                | "program files"
                | "program files (x86)"
                | "programdata"
                | "appdata"
                | ".hub-worktrees"
                | "recovery"
                | "perflogs"
        )
}

fn is_ignored_sys_file(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "desktop.ini" | "thumbs.db" | ".ds_store"
    )
}

fn mtime_ms(meta: &fs::Metadata) -> Option<f64> {
    let modified = meta.modified().ok()?;
    let dur = modified.duration_since(UNIX_EPOCH).ok()?;
    Some(dur.as_secs_f64() * 1000.0)
}

fn match_file(path: &Path, size: Option<u64>, mtime: Option<f64>) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() {
        return false;
    }
    if let Some(expected) = size {
        if meta.len() != expected {
            return false;
        }
    }
    if let Some(expected_ms) = mtime.filter(|m| m.is_finite() && *m > 0.0) {
        let Some(actual_ms) = mtime_ms(&meta) else {
            return false;
        };
        if (actual_ms - expected_ms).abs() >= 2000.0 {
            return false;
        }
    }
    true
}

fn default_locate_roots(cwd: Option<&Path>, cfg: &V) -> Vec<PathBuf> {
    let mut raw = Vec::new();
    if let Some(c) = cwd {
        raw.push(c.to_path_buf());
    }
    if let Some(home) = home_dir() {
        raw.push(home.join("Desktop"));
        raw.push(home.join("OneDrive").join("Desktop"));
        raw.push(home.join("Downloads"));
        raw.push(home.join("Documents"));
        raw.push(home.join("Pictures"));
    }
    if let Some(extra) = cfg.get("locateRoots").and_then(V::as_array) {
        for item in extra {
            if let Some(s) = item.as_str().filter(|s| !s.trim().is_empty()) {
                raw.push(PathBuf::from(s));
            }
        }
    }
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for dir in raw {
        if !dir.is_dir() {
            continue;
        }
        let key = norm_key(&dir.to_string_lossy());
        if seen.insert(key) {
            out.push(dir);
        }
    }
    out
}

fn locate_file_in_roots(
    name: &str,
    size: Option<u64>,
    mtime: Option<f64>,
    roots: Vec<PathBuf>,
) -> Option<PathBuf> {
    let clean = name.trim();
    if !is_valid_single_name(clean) {
        return None;
    }
    let deadline = Instant::now() + Duration::from_millis(1500);
    let mut queue = VecDeque::new();
    let mut visited = HashSet::new();
    for root in roots {
        if !root.is_dir() {
            continue;
        }
        let key = norm_key(&root.to_string_lossy());
        if visited.insert(key) {
            queue.push_back((root, 0usize));
        }
    }
    while let Some((dir, depth)) = queue.pop_front() {
        if Instant::now() >= deadline || visited.len() > LOCATE_MAX_VISITED {
            break;
        }
        let candidate = dir.join(clean);
        if match_file(&candidate, size, mtime) {
            return Some(candidate);
        }
        if depth >= LOCATE_MAX_DEPTH {
            continue;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if !ft.is_dir() {
                continue;
            }
            let fname = entry.file_name();
            if is_skipped_locate_dir(&fname.to_string_lossy()) {
                continue;
            }
            let child = entry.path();
            let key = norm_key(&child.to_string_lossy());
            if visited.insert(key) {
                queue.push_back((child, depth + 1));
            }
        }
    }
    None
}

#[derive(Debug, Deserialize)]
struct LocateRequest {
    #[serde(default)]
    name: String,
    #[serde(default)]
    size: Option<u64>,
    #[serde(default)]
    mtime: Option<f64>,
    #[serde(default)]
    cwd: Option<String>,
}

async fn locate(headers: HeaderMap, Json(req): Json<LocateRequest>) -> Reply {
    if let Err(reply) = local_only(&headers) {
        return reply;
    }
    let found = tokio::task::spawn_blocking(move || {
        let cfg = read_config_json(Path::new("config.json"));
        let cwd_path = req
            .cwd
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(PathBuf::from);
        let roots = default_locate_roots(cwd_path.as_deref(), &cfg);
        locate_file_in_roots(&req.name, req.size, req.mtime, roots)
            .map(|p| p.to_string_lossy().into_owned())
    })
    .await
    .unwrap_or(None);
    (StatusCode::OK, Json(json!({ "path": found })))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LocateDirChild {
    #[serde(default)]
    name: String,
    #[serde(default)]
    is_dir: bool,
}

#[derive(Debug, Deserialize)]
struct LocateDirSample {
    #[serde(default)]
    name: String,
    #[serde(default)]
    size: Option<u64>,
}

#[derive(Debug, Deserialize)]
struct LocateDirRequest {
    #[serde(default)]
    name: String,
    #[serde(default)]
    children: Vec<LocateDirChild>,
    #[serde(default)]
    samples: Vec<LocateDirSample>,
    #[serde(default)]
    cwd: Option<String>,
}

struct DirRoot {
    dir: PathBuf,
    max_depth: usize,
}

fn collect_dir_roots(cwd: Option<&Path>, cfg: &V) -> Vec<DirRoot> {
    let mut raw: Vec<(PathBuf, usize)> = Vec::new();
    let mut push_root = |p: PathBuf, max_depth: usize, allow_internal: bool| {
        let s = p.to_string_lossy();
        if !allow_internal
            && (s.contains(".hub-worktrees") || s.contains("hub-project-plan-"))
        {
            return;
        }
        if p.is_dir() {
            raw.push((p, max_depth));
        }
    };
    if let Some(c) = cwd {
        push_root(c.to_path_buf(), 4, true);
        if let Some(p1) = c.parent() {
            push_root(p1.to_path_buf(), 3, false);
            if let Some(p2) = p1.parent() {
                push_root(p2.to_path_buf(), 2, false);
            }
        }
    }
    if let Some(home) = home_dir() {
        for sub in [
            "Desktop",
            "OneDrive\\Desktop",
            "Downloads",
            "Documents",
            "Pictures",
        ] {
            push_root(home.join(sub), 4, false);
        }
        push_root(home, 4, false);
    }
    if let Some(extra) = cfg.get("locateRoots").and_then(V::as_array) {
        for item in extra {
            if let Some(s) = item.as_str().filter(|s| !s.trim().is_empty()) {
                push_root(PathBuf::from(s), 4, false);
            }
        }
    }
    let mut index_map = std::collections::HashMap::<String, usize>::new();
    let mut out: Vec<DirRoot> = Vec::new();
    for (dir, max_depth) in raw {
        let key = norm_key(&dir.to_string_lossy());
        if let Some(&idx) = index_map.get(&key) {
            if max_depth > out[idx].max_depth {
                out[idx].max_depth = max_depth;
            }
        } else {
            index_map.insert(key, out.len());
            out.push(DirRoot { dir, max_depth });
        }
    }
    out
}

fn dir_matches_spec(
    dir_path: &Path,
    target_key: &str,
    children: &[LocateDirChild],
    samples: &[LocateDirSample],
) -> bool {
    let Some(base) = dir_path.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    if norm_key(base) != target_key || !dir_path.is_dir() {
        return false;
    }
    for s in samples {
        if let Some(expected_size) = s.size {
            let Ok(meta) = fs::metadata(dir_path.join(&s.name)) else {
                return false;
            };
            if !meta.is_file() || meta.len() != expected_size {
                return false;
            }
        }
    }
    if children.is_empty() {
        return true;
    }
    let Ok(entries) = fs::read_dir(dir_path) else {
        return false;
    };
    let mut by_name = std::collections::HashMap::new();
    for entry in entries.flatten() {
        let fname = entry.file_name();
        let name_str = fname.to_string_lossy();
        if is_ignored_sys_file(&name_str) {
            continue;
        }
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
        by_name.insert(norm_key(&name_str), is_dir);
    }
    children
        .iter()
        .all(|c| by_name.get(&norm_key(&c.name)) == Some(&c.is_dir))
}

fn locate_dir_in_roots(
    name: &str,
    children: &[LocateDirChild],
    samples: &[LocateDirSample],
    roots: Vec<DirRoot>,
) -> V {
    let clean = name.trim();
    if !is_valid_single_name(clean) {
        return json!({ "path": V::Null, "matches": [], "ambiguous": false });
    }
    let target_key = norm_key(clean);
    let clean_children: Vec<LocateDirChild> = children
        .iter()
        .filter(|c| !c.name.is_empty())
        .take(60)
        .map(|c| LocateDirChild {
            name: c.name.clone(),
            is_dir: c.is_dir,
        })
        .collect();
    let clean_samples: Vec<LocateDirSample> = samples
        .iter()
        .filter(|s| !s.name.is_empty() && s.size.is_some())
        .take(5)
        .map(|s| LocateDirSample {
            name: s.name.clone(),
            size: s.size,
        })
        .collect();

    let deadline = Instant::now() + Duration::from_millis(3500);
    let mut matched_keys = HashSet::new();
    let mut matches: Vec<String> = Vec::new();

    for r in roots {
        if Instant::now() >= deadline || matches.len() >= LOCATE_DIR_MAX_MATCHES {
            break;
        }
        let mut visited = HashSet::new();
        let mut queue = VecDeque::new();
        let key = norm_key(&r.dir.to_string_lossy());
        if visited.insert(key) {
            queue.push_back((r.dir, 0usize, r.max_depth));
        }

        while let Some((dir, depth, max_depth)) = queue.pop_front() {
            if Instant::now() >= deadline
                || matches.len() >= LOCATE_DIR_MAX_MATCHES
                || visited.len() > LOCATE_DIR_MAX_VISITED
            {
                break;
            }
            let dir_key = norm_key(&dir.to_string_lossy());
            if !matched_keys.contains(&dir_key)
                && dir_matches_spec(&dir, &target_key, &clean_children, &clean_samples)
            {
                matched_keys.insert(dir_key);
                matches.push(dir.to_string_lossy().into_owned());
                if matches.len() >= LOCATE_DIR_MAX_MATCHES {
                    break;
                }
            }
            let direct_hit = dir.join(clean);
            let hit_key = norm_key(&direct_hit.to_string_lossy());
            if !matched_keys.contains(&hit_key)
                && dir_matches_spec(&direct_hit, &target_key, &clean_children, &clean_samples)
            {
                matched_keys.insert(hit_key);
                matches.push(direct_hit.to_string_lossy().into_owned());
                if matches.len() >= LOCATE_DIR_MAX_MATCHES {
                    break;
                }
            }
            if depth >= max_depth {
                continue;
            }
            let Ok(entries) = fs::read_dir(&dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let Ok(ft) = entry.file_type() else {
                    continue;
                };
                if !ft.is_dir() {
                    continue;
                }
                let fname = entry.file_name();
                if is_skipped_locate_dir_extended(&fname.to_string_lossy()) {
                    continue;
                }
                let child = entry.path();
                let ck = norm_key(&child.to_string_lossy());
                if visited.insert(ck) {
                    queue.push_back((child, depth + 1, max_depth));
                }
            }
        }
    }

    let first = matches.first().cloned();
    let ambiguous = matches.len() > 1;
    json!({ "path": first, "matches": matches, "ambiguous": ambiguous })
}

async fn locate_dir(headers: HeaderMap, Json(req): Json<LocateDirRequest>) -> Reply {
    if let Err(reply) = local_only(&headers) {
        return reply;
    }
    let result = tokio::task::spawn_blocking(move || {
        let cfg = read_config_json(Path::new("config.json"));
        let cwd_path = req
            .cwd
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(PathBuf::from);
        let roots = collect_dir_roots(cwd_path.as_deref(), &cfg);
        locate_dir_in_roots(&req.name, &req.children, &req.samples, roots)
    })
    .await
    .unwrap_or_else(|_| json!({ "path": V::Null, "matches": [], "ambiguous": false }));
    (StatusCode::OK, Json(result))
}

fn operator_dir() -> String {
    env::current_dir()
        .ok()
        .and_then(|d| d.parent().map(|p| p.join("operator")))
        .unwrap_or_else(|| PathBuf::from("operator"))
        .to_string_lossy()
        .into_owned()
}

fn operator_payload(cfg: &V, term: Option<V>, dir: &str) -> V {
    let oc = cfg.get("operator").and_then(V::as_object);
    let get = |k: &str| oc.and_then(|m| m.get(k));
    let enabled = get("enabled").and_then(V::as_bool).unwrap_or(true);
    let agent = match get("agent").and_then(V::as_str) {
        Some(a @ ("claude" | "codex" | "agy" | "local")) => a,
        _ => "claude",
    };
    let server_id = get("serverId").and_then(V::as_str).unwrap_or("");
    let model = get("model").and_then(V::as_str).unwrap_or("");
    let effort = get("effort").and_then(V::as_str).unwrap_or("");
    let check_every_min = get("checkEveryMin")
        .and_then(V::as_i64)
        .unwrap_or(180)
        .clamp(0, 1440);
    let skip_permissions = get("skipPermissions").and_then(V::as_bool).unwrap_or(true);
    let notice_deliver = get("noticeDeliver").and_then(V::as_bool).unwrap_or(false);
    let has_custom_command = get("command")
        .and_then(V::as_array)
        .is_some_and(|a| !a.is_empty());

    let base_ms = term
        .as_ref()
        .and_then(|t| {
            t.get("lastCheckAt")
                .and_then(V::as_i64)
                .or_else(|| t.get("startedAt").and_then(V::as_i64))
        })
        .unwrap_or(0);
    let next_check_due = if check_every_min > 0 && base_ms > 0 {
        Some(base_ms + check_every_min * 60_000)
    } else {
        None
    };

    json!({
        "nextCheckDue": next_check_due,
        "enabled": enabled,
        "agent": agent,
        "serverId": server_id,
        "apiChat": V::Null,
        "model": model,
        "effort": effort,
        "checkEveryMin": check_every_min,
        "skipPermissions": skip_permissions,
        "noticeDeliver": notice_deliver,
        "hasCustomCommand": has_custom_command,
        "term": term,
        "dir": dir,
    })
}

fn validate_and_save_operator(config_path: &Path, patch: &Map<String, V>) -> Result<V, String> {
    if let Some(v) = patch.get("agent") {
        let Some(a) = v.as_str() else {
            return Err("지원하지 않는 관제 에이전트입니다.".into());
        };
        if !matches!(a, "claude" | "codex" | "agy" | "local") {
            return Err("지원하지 않는 관제 에이전트입니다.".into());
        }
    }
    if let Some(v) = patch.get("enabled") {
        if !v.is_boolean() {
            return Err("enabled 값은 불리언이어야 합니다.".into());
        }
    }
    if let Some(v) = patch.get("skipPermissions") {
        if !v.is_boolean() {
            return Err("skipPermissions 값은 불리언이어야 합니다.".into());
        }
    }
    if let Some(v) = patch.get("noticeDeliver") {
        if !v.is_boolean() {
            return Err("noticeDeliver 값은 불리언이어야 합니다.".into());
        }
    }
    if let Some(v) = patch.get("checkEveryMin") {
        let Some(n) = v.as_f64() else {
            return Err("checkEveryMin 값은 숫자여야 합니다.".into());
        };
        if !n.is_finite() || n < 0.0 {
            return Err("checkEveryMin 값은 0 이상의 숫자여야 합니다.".into());
        }
    }
    if let Some(v) = patch.get("serverId") {
        if !v.is_string() {
            return Err("serverId 값은 문자열이어야 합니다.".into());
        }
    }
    if let Some(v) = patch.get("model") {
        if !v.is_string() {
            return Err("model 값은 문자열이어야 합니다.".into());
        }
    }
    if let Some(v) = patch.get("effort") {
        if !v.is_string() {
            return Err("effort 값은 문자열이어야 합니다.".into());
        }
    }
    if let Some(v) = patch.get("action") {
        if !v.is_null()
            && !matches!(v.as_str(), Some("save" | "stop" | "restart"))
        {
            return Err("지원하지 않는 action입니다.".into());
        }
    }

    let _guard = OPERATOR_LOCK
        .lock()
        .map_err(|_| "설정을 잠글 수 없습니다.".to_owned())?;
    let mut cfg = read_config_json(config_path);
    let mut next = cfg
        .get("operator")
        .and_then(V::as_object)
        .cloned()
        .unwrap_or_default();

    if let Some(agent) = patch.get("agent").and_then(V::as_str) {
        next.insert("agent".into(), json!(agent));
        next.remove("command");
    }
    if let Some(server_id) = patch.get("serverId").and_then(V::as_str) {
        let trimmed: String = server_id.chars().take(128).collect();
        next.insert("serverId".into(), json!(trimmed));
    }
    if let Some(model) = patch.get("model").and_then(V::as_str) {
        let trimmed: String = model.trim().chars().take(200).collect();
        if trimmed.is_empty() {
            next.remove("model");
        } else {
            next.insert("model".into(), json!(trimmed));
        }
    }
    if let Some(effort) = patch.get("effort").and_then(V::as_str) {
        let trimmed: String = effort.trim().chars().take(64).collect();
        if trimmed.is_empty() {
            next.remove("effort");
        } else {
            next.insert("effort".into(), json!(trimmed));
        }
    }
    if let Some(enabled) = patch.get("enabled").and_then(V::as_bool) {
        next.insert("enabled".into(), json!(enabled));
    }
    if let Some(skip) = patch.get("skipPermissions").and_then(V::as_bool) {
        next.insert("skipPermissions".into(), json!(skip));
    }
    if let Some(deliver) = patch.get("noticeDeliver").and_then(V::as_bool) {
        next.insert("noticeDeliver".into(), json!(deliver));
    }
    if let Some(mins) = patch.get("checkEveryMin").and_then(V::as_f64) {
        let rounded = mins.round().clamp(0.0, 1440.0) as i64;
        next.insert("checkEveryMin".into(), json!(rounded));
    }

    cfg["operator"] = V::Object(next);
    write_config_atomic(config_path, &cfg)?;
    crate::history::policy::invalidate("config.json");
    Ok(cfg)
}

async fn find_operator_term(h: &Hub) -> Option<V> {
    let (terms, _) = h.host.display(&h.auth.token).await.ok()?;
    terms
        .into_iter()
        .find(|t| t["operator"] == true && t["exited"].is_null())
}

async fn operator_get(State(h): State<Hub>, headers: HeaderMap) -> Reply {
    if let Err(reply) = local_only(&headers) {
        return reply;
    }
    let term = find_operator_term(&h).await;
    let (cfg, dir) = tokio::task::spawn_blocking(|| {
        (read_config_json(Path::new("config.json")), operator_dir())
    })
    .await
    .unwrap_or_else(|_| (json!({}), "operator".to_owned()));
    (StatusCode::OK, Json(operator_payload(&cfg, term, &dir)))
}

async fn operator_post(
    State(h): State<Hub>,
    headers: HeaderMap,
    Json(body): Json<V>,
) -> Reply {
    if let Err(reply) = local_only(&headers) {
        return reply;
    }
    let Some(patch) = body.as_object().cloned() else {
        return bad_request("잘못된 요청 형식입니다.");
    };
    let action = patch
        .get("action")
        .and_then(V::as_str)
        .unwrap_or("save")
        .to_owned();

    let saved = tokio::task::spawn_blocking(move || {
        let cfg = validate_and_save_operator(Path::new("config.json"), &patch)?;
        Ok::<(V, String), String>((cfg, operator_dir()))
    })
    .await;

    let (cfg, dir) = match saved {
        Ok(Ok(pair)) => pair,
        Ok(Err(msg)) => return bad_request(&msg),
        Err(_) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({"error": "관제 설정을 저장하지 못했습니다."})),
            );
        }
    };

    if matches!(action.as_str(), "stop" | "restart") {
        if let Some(cur) = find_operator_term(&h).await {
            if let Some(id) = cur.get("id").and_then(V::as_str) {
                let _ = crate::lifecycle::run(
                    h.clone(),
                    "/api/term/close",
                    json!({ "id": id }),
                    true,
                )
                .await;
            }
        }
    }

    let term = find_operator_term(&h).await;
    let mut payload = operator_payload(&cfg, term, &dir);
    if let Some(obj) = payload.as_object_mut() {
        obj.insert("ok".into(), json!(true));
    }
    (StatusCode::OK, Json(payload))
}

fn find_agy_swap_exe() -> Option<PathBuf> {
    let expected_name = if cfg!(windows) {
        "agy-swap.exe"
    } else {
        "agy-swap"
    };
    let is_valid = |p: &Path| {
        p.file_name().is_some_and(|n| n == expected_name) && p.is_file()
    };

    let cfg = read_config_json(Path::new("config.json"));
    if let Some(custom) = cfg.get("agySwap").and_then(V::as_str).filter(|s| !s.is_empty()) {
        let p = PathBuf::from(custom);
        if p.is_absolute() && is_valid(&p) {
            return Some(p);
        }
    }
    if let Some(home) = home_dir() {
        for sub in ["AppData/Local/Programs/agy-swap", ".local/bin"] {
            let p = home.join(sub).join(expected_name);
            if is_valid(&p) {
                return Some(p);
            }
        }
    }
    if let Some(paths) = env::var_os("PATH") {
        for dir in env::split_paths(&paths) {
            let p = dir.join(expected_name);
            if is_valid(&p) {
                return Some(p);
            }
        }
    }
    None
}

fn find_ccd_exe() -> Option<PathBuf> {
    let name = if cfg!(windows) { "ccd.exe" } else { "ccd" };
    if let Ok(cur) = env::current_exe() {
        let sibling = cur.with_file_name(name);
        if sibling.is_file() {
            return Some(sibling);
        }
    }
    let paths = env::var_os("PATH")?;
    env::split_paths(&paths)
        .map(|d| d.join(name))
        .find(|p| p.is_file())
}

async fn codex_add(State(h): State<Hub>, headers: HeaderMap) -> Reply {
    if let Err(reply) = local_only(&headers) {
        return reply;
    }
    if h.host.launch {
        if let Ok(Some(exe)) = tokio::task::spawn_blocking(find_ccd_exe).await {
            let cwd = env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
            let now = crate::usage::millis();
            let id = format!("codex-add-{now}");
            let body = json!({
                "id": id,
                "cwd": cwd,
                "cmd": exe,
                "args": ["codex", "add"],
                "meta": {
                    "title": "Codex 계정 추가",
                    "agent": "codex",
                    "cwd": cwd,
                    "status": "idle",
                    "spawnedAt": now,
                }
            });
            if let Ok(term) = crate::launch::start_pty(&h, body).await {
                return (
                    StatusCode::OK,
                    Json(json!({ "ok": true, "command": "ccd codex add", "term": term })),
                );
            }
        }
    }
    (
        StatusCode::OK,
        Json(json!({ "ok": true, "command": "ccd codex add" })),
    )
}

async fn agy_add(State(h): State<Hub>, headers: HeaderMap) -> Reply {
    if let Err(reply) = local_only(&headers) {
        return reply;
    }
    let (enabled, swap_exe) = tokio::task::spawn_blocking(|| {
        let cfg = read_config_json(Path::new("config.json"));
        let enabled = cfg.get("antigravity").and_then(V::as_bool) == Some(true);
        let exe = if enabled { find_agy_swap_exe() } else { None };
        (enabled, exe)
    })
    .await
    .unwrap_or((false, None));

    if !h.dashboard.agy && !enabled {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({
                "error": "Antigravity 지원이 꺼져 있습니다 (config.json \"antigravity\": true)"
            })),
        );
    }

    let Some(exe) = swap_exe else {
        return bad_request("agy-swap이 설치되어 있지 않습니다.");
    };

    if h.host.launch {
        let cwd = env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
        let now = crate::usage::millis();
        let id = format!("agy-add-{now}");
        let body = json!({
            "id": id,
            "cwd": cwd,
            "cmd": exe,
            "args": ["add"],
            "meta": {
                "title": "Antigravity 계정 추가",
                "agent": "agy",
                "cwd": cwd,
                "status": "idle",
                "spawnedAt": now,
            }
        });
        if let Ok(term) = crate::launch::start_pty(&h, body).await {
            return (
                StatusCode::OK,
                Json(json!({ "ok": true, "term": term })),
            );
        }
    }

    (StatusCode::OK, Json(json!({ "ok": true })))
}

async fn admin_reload(headers: HeaderMap, body: axum::body::Bytes) -> Reply {
    if let Err(reply) = local_only(&headers) {
        return reply;
    }
    let parsed = serde_json::from_slice::<V>(&body).unwrap_or(V::Null);
    let requested: Vec<String> = parsed
        .get("modules")
        .and_then(V::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_else(|| vec!["gpu".to_owned(), "research".to_owned()]);
    let reloaded: Vec<String> = requested
        .into_iter()
        .filter(|m| matches!(m.as_str(), "gpu" | "research" | "calendar" | "schedules"))
        .collect();
    crate::history::policy::invalidate("config.json");
    (
        StatusCode::OK,
        Json(json!({ "ok": true, "reloaded": reloaded, "native": true })),
    )
}

async fn services_tray(headers: HeaderMap) -> Reply {
    if let Err(reply) = local_only(&headers) {
        return reply;
    }
    (StatusCode::OK, Json(json!({ "ok": false, "native": true })))
}

async fn shutdown(
    State(h): State<Hub>,
    headers: HeaderMap,
    body: axum::body::Bytes,
) -> Reply {
    if let Err(reply) = local_only(&headers) {
        return reply;
    }
    let b = serde_json::from_slice::<V>(&body).unwrap_or(V::Null);
    let live_count = match h.host.display(&h.auth.token).await {
        Ok((terms, _)) => terms.iter().filter(|t| t["exited"].is_null()).count(),
        Err(_) => 0,
    };
    if live_count > 0 && b["force"] != true {
        return (
            StatusCode::CONFLICT,
            Json(json!({
                "ok": false,
                "error": "실행 중인 터미널이 있어 종료할 수 없습니다."
            })),
        );
    }
    let _ = h.stop.send(true);
    (
        StatusCode::OK,
        Json(json!({ "ok": true, "terms": live_count })),
    )
}

fn is_opt_str(obj: &Map<String, V>, key: &str) -> bool {
    obj.get(key).is_none_or(V::is_string)
}

fn validate_subagent_hook(v: &V) -> Result<bool, &'static str> {
    let Some(obj) = v.as_object() else {
        return Err("잘못된 요청 형식입니다.");
    };
    if let Some(term_id) = obj.get("termId") {
        if !(term_id.is_string() || term_id.is_number()) {
            return Err("잘못된 요청 형식입니다.");
        }
    }
    for key in [
        "sessionId",
        "session_id",
        "agent",
        "event",
        "hook",
        "hook_event_name",
        "subagentId",
        "subagent_id",
    ] {
        if !is_opt_str(obj, key) {
            return Err("잘못된 요청 형식입니다.");
        }
    }
    if let Some(data) = obj.get("data") {
        let Some(data_obj) = data.as_object() else {
            return Err("잘못된 요청 형식입니다.");
        };
        for key in [
            "hook_event_name",
            "tool_name",
            "session_id",
            "subagent_id",
        ] {
            if !is_opt_str(data_obj, key) {
                return Err("잘못된 요청 형식입니다.");
            }
        }
        for key in ["tool_use_id", "call_id"] {
            if let Some(id) = data_obj.get(key) {
                let Some(s) = id.as_str() else {
                    return Err("잘못된 요청 형식입니다.");
                };
                if s.len() > 200 {
                    return Err("잘못된 요청 형식입니다.");
                }
            }
        }
    }

    let has_hook_field = [
        "sessionId",
        "session_id",
        "termId",
        "agent",
        "event",
        "hook",
        "hook_event_name",
        "subagentId",
        "subagent_id",
        "data",
    ]
    .iter()
    .any(|k| obj.contains_key(*k));
    if !has_hook_field {
        return Err("잘못된 요청 형식입니다.");
    }

    let should_publish = obj.contains_key("event")
        || obj.contains_key("hook")
        || obj.contains_key("hook_event_name")
        || obj.contains_key("subagentId")
        || obj.contains_key("subagent_id")
        || obj
            .get("data")
            .and_then(V::as_object)
            .is_some_and(|d| {
                d.contains_key("hook_event_name")
                    || d.contains_key("subagent_id")
                    || d.contains_key("session_id")
            });
    Ok(should_publish)
}

async fn subagent_hook(
    State(h): State<Hub>,
    headers: HeaderMap,
    body: axum::body::Bytes,
) -> Reply {
    if let Err(reply) = local_only(&headers) {
        return reply;
    }
    let Ok(parsed) = serde_json::from_slice::<V>(&body) else {
        return bad_request("잘못된 요청 형식입니다.");
    };
    let should_publish = match validate_subagent_hook(&parsed) {
        Ok(publish) => publish,
        Err(msg) => return bad_request(msg),
    };
    if should_publish {
        for name in ["overview", "recent"] {
            crate::events::publish(&h.bus, name, &json!({}));
        }
    }
    (StatusCode::OK, Json(json!({ "ok": true })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn locate_finds_matching_file_and_skips_ignored_dirs() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let sub = root.join("project").join("src");
        fs::create_dir_all(&sub).unwrap();
        let target = sub.join("report.txt");
        fs::write(&target, b"hello world").unwrap();

        let ignored = root.join("node_modules").join("pkg");
        fs::create_dir_all(&ignored).unwrap();
        fs::write(ignored.join("ignored.txt"), b"skip me").unwrap();

        let found = locate_file_in_roots("report.txt", Some(11), None, vec![root.to_path_buf()]);
        assert_eq!(found.as_deref(), Some(target.as_path()));

        let wrong_size =
            locate_file_in_roots("report.txt", Some(99), None, vec![root.to_path_buf()]);
        assert!(wrong_size.is_none());

        let skipped =
            locate_file_in_roots("ignored.txt", None, None, vec![root.to_path_buf()]);
        assert!(skipped.is_none());
    }

    #[test]
    fn locate_dir_finds_matching_directory_with_children() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let target = root.join("workspace").join("alpha");
        fs::create_dir_all(target.join("src")).unwrap();
        fs::write(target.join("README.md"), b"readme").unwrap();

        let children = vec![
            LocateDirChild {
                name: "src".into(),
                is_dir: true,
            },
            LocateDirChild {
                name: "README.md".into(),
                is_dir: false,
            },
        ];
        let samples = vec![LocateDirSample {
            name: "README.md".into(),
            size: Some(6),
        }];
        let roots = vec![DirRoot {
            dir: root.to_path_buf(),
            max_depth: 4,
        }];
        let res = locate_dir_in_roots("alpha", &children, &samples, roots);
        assert_eq!(
            res["path"].as_str(),
            Some(target.to_string_lossy().as_ref())
        );
        assert_eq!(res["ambiguous"], json!(false));

        let bad_children = vec![LocateDirChild {
            name: "missing.txt".into(),
            is_dir: false,
        }];
        let miss = locate_dir_in_roots(
            "alpha",
            &bad_children,
            &[],
            vec![DirRoot {
                dir: root.to_path_buf(),
                max_depth: 4,
            }],
        );
        assert!(miss["path"].is_null());
    }

    #[test]
    fn operator_config_round_trip_updates_atomically_and_rejects_invalid_agent() {
        let tmp = tempfile::tempdir().unwrap();
        let cfg_path = tmp.path().join("config.json");
        fs::write(
            &cfg_path,
            r#"{"port": 7777, "operator": {"command": ["custom"]}}"#,
        )
        .unwrap();

        let mut bad_patch = Map::new();
        bad_patch.insert("agent".into(), json!("invalid-cli"));
        assert!(validate_and_save_operator(&cfg_path, &bad_patch).is_err());

        let mut patch = Map::new();
        patch.insert("agent".into(), json!("codex"));
        patch.insert("enabled".into(), json!(false));
        patch.insert("checkEveryMin".into(), json!(45));
        patch.insert("skipPermissions".into(), json!(false));
        patch.insert("noticeDeliver".into(), json!(true));
        patch.insert("model".into(), json!("gpt-5"));
        patch.insert("effort".into(), json!("high"));

        let saved = validate_and_save_operator(&cfg_path, &patch).unwrap();
        assert_eq!(saved["port"], json!(7777));

        let reloaded = read_config_json(&cfg_path);
        let payload = operator_payload(&reloaded, None, "D:\\operator");
        assert_eq!(payload["agent"], json!("codex"));
        assert_eq!(payload["enabled"], json!(false));
        assert_eq!(payload["checkEveryMin"], json!(45));
        assert_eq!(payload["skipPermissions"], json!(false));
        assert_eq!(payload["noticeDeliver"], json!(true));
        assert_eq!(payload["model"], json!("gpt-5"));
        assert_eq!(payload["effort"], json!("high"));
        assert_eq!(payload["hasCustomCommand"], json!(false));
        assert_eq!(payload["dir"], json!("D:\\operator"));
    }

    #[test]
    fn subagent_hook_validation_accepts_valid_payloads_and_rejects_invalid() {
        assert!(validate_subagent_hook(&json!(null)).is_err());
        assert!(validate_subagent_hook(&json!([])).is_err());
        assert!(validate_subagent_hook(&json!({})).is_err());
        assert!(validate_subagent_hook(&json!({"sessionId": 123})).is_err());
        assert!(validate_subagent_hook(&json!({"data": "not-an-object"})).is_err());

        let direct = json!({
            "sessionId": "sid-1",
            "agent": "claude",
            "event": "PreToolUse",
            "subagentId": "sub-1"
        });
        assert_eq!(validate_subagent_hook(&direct), Ok(true));

        let native = json!({
            "termId": "1",
            "data": {
                "hook_event_name": "PostToolUse",
                "tool_name": "Agent",
                "tool_use_id": "tu-123",
                "session_id": "sid-2",
                "subagent_id": "sub-2"
            }
        });
        assert_eq!(validate_subagent_hook(&native), Ok(true));

        let minimal = json!({
            "sessionId": "sid-3",
            "agent": "codex"
        });
        assert_eq!(validate_subagent_hook(&minimal), Ok(false));
    }
}
