use super::{FILE, Hub, Json, LOCK, StatusCode, V, json, policy, sessions, text, view};
use axum::{
    Router,
    body::Bytes,
    extract::State,
    http::HeaderMap,
    routing::{get, post},
};
use std::{
    cmp::Ordering,
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::{
        LazyLock, Mutex,
        atomic::{AtomicBool, Ordering as AtomicOrdering},
    },
    time::{Duration, Instant},
};

type Reply = (StatusCode, Json<V>);

const ERR_LOCAL: &str = "허브 PC에서만 변경할 수 있습니다.";
const ERR_IO: &str = "저장된 정보를 읽거나 변경할 수 없습니다.";
const DEFAULT_API_BASE: &str = "https://api.github.com";

static ETAG: LazyLock<Mutex<String>> = LazyLock::new(|| Mutex::new(String::new()));
static PROGRESS: LazyLock<Mutex<V>> = LazyLock::new(|| {
    Mutex::new(json!({
        "active": false,
        "phase": "idle",
        "percent": 0,
        "message": "",
        "error": null,
        "startedAt": null,
    }))
});
static RUNNING: AtomicBool = AtomicBool::new(false);
static PREFLIGHT_CACHE: LazyLock<Mutex<Option<(Instant, PathBuf, V)>>> =
    LazyLock::new(|| Mutex::new(None));
const PREFLIGHT_CACHE_TTL: Duration = Duration::from_secs(5);

struct RunningGuard;
impl Drop for RunningGuard {
    fn drop(&mut self) {
        RUNNING.store(false, AtomicOrdering::SeqCst);
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct Semver {
    pub major: u32,
    pub minor: u32,
    pub patch: u32,
    pub pre: Vec<String>,
}

pub(super) fn parse_semver(raw: &str) -> Option<Semver> {
    let s = raw.trim();
    let s = s.strip_prefix(['v', 'V']).unwrap_or(s);
    let (without_build, build_valid) = match s.split_once('+') {
        Some((head, build)) => (
            head,
            !build.is_empty()
                && build
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-'),
        ),
        None => (s, true),
    };
    if !build_valid {
        return None;
    }
    let (core, pre) = match without_build.split_once('-') {
        Some((head, pre_str)) => {
            if pre_str.is_empty()
                || !pre_str
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
            {
                return None;
            }
            (head, pre_str.split('.').map(str::to_owned).collect())
        }
        None => (without_build, Vec::new()),
    };
    if !core.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
        return None;
    }
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u32>().ok()?;
    let minor = parts.next()?.parse::<u32>().ok()?;
    let patch = parts.next()?.parse::<u32>().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some(Semver {
        major,
        minor,
        patch,
        pre,
    })
}

pub(super) fn compare_semver(a: &str, b: &str) -> Ordering {
    let (Some(pa), Some(pb)) = (parse_semver(a), parse_semver(b)) else {
        return Ordering::Equal;
    };
    let base = pa
        .major
        .cmp(&pb.major)
        .then_with(|| pa.minor.cmp(&pb.minor))
        .then_with(|| pa.patch.cmp(&pb.patch));
    if base != Ordering::Equal {
        return base;
    }
    match (pa.pre.is_empty(), pb.pre.is_empty()) {
        (true, true) => return Ordering::Equal,
        (true, false) => return Ordering::Greater,
        (false, true) => return Ordering::Less,
        (false, false) => {}
    }
    let len = pa.pre.len().max(pb.pre.len());
    for i in 0..len {
        match (pa.pre.get(i), pb.pre.get(i)) {
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (None, None) => return Ordering::Equal,
            (Some(x), Some(y)) => {
                let nx = !x.is_empty() && x.bytes().all(|b| b.is_ascii_digit());
                let ny = !y.is_empty() && y.bytes().all(|b| b.is_ascii_digit());
                let ord = match (nx, ny) {
                    (true, true) => match (x.parse::<u64>(), y.parse::<u64>()) {
                        (Ok(ix), Ok(iy)) => ix.cmp(&iy),
                        _ => x.cmp(y),
                    },
                    (true, false) => Ordering::Less,
                    (false, true) => Ordering::Greater,
                    (false, false) => x.cmp(y),
                };
                if ord != Ordering::Equal {
                    return ord;
                }
            }
        }
    }
    Ordering::Equal
}

pub(super) fn parse_github_repo(remote_url: &str) -> Option<String> {
    static RE: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(
            r"(?i)github\.com[:/]([a-z\d][a-z\d-]{0,38}/[a-z\d_.-]{1,100}?)(?:\.git)?/?$",
        )
        .expect("valid github repo regex")
    });
    let raw = remote_url.trim();
    if raw.is_empty() {
        return None;
    }
    RE.captures(raw).map(|caps| caps[1].to_owned())
}

fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn json_err(code: StatusCode, msg: impl Into<String>) -> Reply {
    (code, Json(json!({ "ok": false, "error": msg.into() })))
}

fn require_local(headers: &HeaderMap) -> Result<(), Reply> {
    if sessions::local(headers) {
        Ok(())
    } else {
        Err(json_err(StatusCode::FORBIDDEN, ERR_LOCAL))
    }
}

fn parse_optional_json(bytes: &[u8]) -> Result<V, Reply> {
    if bytes.iter().all(|b| b.is_ascii_whitespace()) {
        return Ok(json!({}));
    }
    serde_json::from_slice(bytes)
        .map_err(|_| json_err(StatusCode::BAD_REQUEST, "잘못된 JSON 요청입니다."))
}

fn read_json_file(path: &Path) -> V {
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<V>(s.trim_start_matches('\u{feff}')).ok())
        .filter(V::is_object)
        .unwrap_or_else(|| json!({}))
}

fn git_run(repo_root: &Path, args: &[&str]) -> Result<String, String> {
    let mut cmd = Command::new("git");
    cmd.args(args)
        .current_dir(repo_root)
        .env("GIT_TERMINAL_PROMPT", "0");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let output = cmd
        .output()
        .map_err(|e| format!("git execution failed: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_owned();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_owned();
        let msg = if !stderr.is_empty() { stderr } else { stdout };
        return Err(if msg.is_empty() {
            format!("git exited with status {}", output.status)
        } else {
            msg
        });
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .trim_end_matches(['\r', '\n'])
        .to_owned())
}

fn git_trimmed(repo_root: &Path, args: &[&str]) -> String {
    git_run(repo_root, args)
        .map(|s| s.trim().to_owned())
        .unwrap_or_default()
}

fn dirty_files(repo_root: &Path) -> Vec<String> {
    git_run(repo_root, &["status", "--porcelain"])
        .map(|out| {
            out.lines()
                .filter(|line| !line.is_empty())
                .take(50)
                .map(str::to_owned)
                .collect()
        })
        .unwrap_or_default()
}

fn repo_root_from(base_dir: &Path) -> PathBuf {
    if base_dir.join(".git").exists() {
        return base_dir.to_path_buf();
    }
    if let Some(parent) = base_dir.parent() {
        return parent.to_path_buf();
    }
    base_dir.to_path_buf()
}

fn current_dirs() -> (PathBuf, PathBuf) {
    let base_dir = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    let repo_root = repo_root_from(&base_dir);
    (base_dir, repo_root)
}

fn local_info(repo_root: &Path, base_dir: &Path) -> V {
    let root_version_file = repo_root.join("VERSION");
    let root_version = fs::read_to_string(&root_version_file)
        .ok()
        .map(|s| {
            let trimmed = s.trim_start_matches('\u{feff}').trim();
            trimmed
                .strip_prefix(['v', 'V'])
                .unwrap_or(trimmed)
                .to_owned()
        })
        .unwrap_or_default();
    let pkg = read_json_file(&base_dir.join("package.json"));
    let tauri = read_json_file(&repo_root.join("desktop").join("tauri.conf.json"));
    let pkg_version = if parse_semver(&root_version).is_some() {
        root_version
    } else {
        pkg["version"].as_str().unwrap_or("0.0.0").to_owned()
    };
    let tauri_version = tauri["version"].as_str().unwrap_or("").to_owned();
    let is_git_repo = repo_root.join(".git").exists();

    let mut commit = String::new();
    let mut full_commit = String::new();
    let mut branch = String::new();
    let mut tag = String::new();
    let mut repo = std::env::var("HUB_UPDATE_REPO")
        .ok()
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty())
        .unwrap_or_default();

    if is_git_repo {
        commit = git_trimmed(repo_root, &["rev-parse", "--short", "HEAD"]);
        full_commit = git_trimmed(repo_root, &["rev-parse", "HEAD"]);
        branch = git_trimmed(repo_root, &["rev-parse", "--abbrev-ref", "HEAD"]);
        tag = git_trimmed(repo_root, &["describe", "--tags", "--exact-match"]);
        if repo.is_empty() {
            let remote_url = git_trimmed(repo_root, &["remote", "get-url", "origin"]);
            repo = parse_github_repo(&remote_url).unwrap_or_default();
        }
    }

    let version = if parse_semver(&tag).is_some() {
        tag.strip_prefix(['v', 'V']).unwrap_or(&tag).to_owned()
    } else {
        pkg_version.clone()
    };
    let display_version = if !tag.is_empty() {
        tag.clone()
    } else {
        format!("v{version}")
    };
    let is_detached_head = is_git_repo && branch == "HEAD";
    let version_mismatch = if !tauri_version.is_empty()
        && parse_semver(&tauri_version).is_some()
        && parse_semver(&version).is_some()
        && compare_semver(&version, &tauri_version) != Ordering::Equal
    {
        json!({ "hub": version, "desktop": tauri_version })
    } else {
        V::Null
    };

    json!({
        "version": version,
        "displayVersion": display_version,
        "pkgVersion": pkg_version,
        "tauriVersion": tauri_version,
        "versionMismatch": version_mismatch,
        "tag": tag,
        "commit": commit,
        "fullCommit": full_commit,
        "branch": branch,
        "isDetachedHead": is_detached_head,
        "repo": repo,
        "isGitRepo": is_git_repo,
    })
}

fn read_git_dir(repo_root: &Path) -> Option<PathBuf> {
    let dot_git = repo_root.join(".git");
    if dot_git.is_dir() {
        return Some(dot_git);
    }
    if dot_git.is_file() {
        let content = fs::read_to_string(&dot_git).ok()?;
        let rest = content.trim().strip_prefix("gitdir:")?.trim();
        if rest.is_empty() {
            return None;
        }
        let path = PathBuf::from(rest);
        return Some(if path.is_absolute() {
            path
        } else {
            repo_root.join(path)
        });
    }
    None
}

fn read_git_ref_commit(git_dir: &Path, ref_name: &str) -> String {
    let common_dir = fs::read_to_string(git_dir.join("commondir"))
        .ok()
        .map(|s| {
            let p = PathBuf::from(s.trim());
            if p.is_absolute() { p } else { git_dir.join(p) }
        });
    let mut dirs = vec![git_dir.to_path_buf()];
    if let Some(cd) = common_dir {
        if cd != git_dir {
            dirs.push(cd);
        }
    }
    for dir in &dirs {
        let loose = dir.join(ref_name);
        if let Ok(raw) = fs::read_to_string(loose) {
            let hex = raw.trim();
            if hex.len() >= 7 && hex.bytes().all(|b| b.is_ascii_hexdigit()) {
                return hex.chars().take(7).collect();
            }
        }
    }
    for dir in &dirs {
        if let Ok(packed) = fs::read_to_string(dir.join("packed-refs")) {
            for line in packed.lines() {
                if line.is_empty() || line.starts_with('#') || line.starts_with('^') {
                    continue;
                }
                if let Some((sha, name)) = line.split_once(' ') {
                    if name.trim() == ref_name && sha.len() >= 7 {
                        return sha.chars().take(7).collect();
                    }
                }
            }
        }
    }
    String::new()
}

/// Fast, subprocess-free local summary for GET `/api/system/update`.
pub(super) fn fast_local_summary() -> V {
    let (base_dir, repo_root) = current_dirs();
    let root_version = fs::read_to_string(repo_root.join("VERSION"))
        .ok()
        .map(|s| {
            let trimmed = s.trim_start_matches('\u{feff}').trim();
            trimmed
                .strip_prefix(['v', 'V'])
                .unwrap_or(trimmed)
                .to_owned()
        })
        .unwrap_or_default();
    let pkg = read_json_file(&base_dir.join("package.json"));
    let version = if parse_semver(&root_version).is_some() {
        root_version
    } else {
        pkg["version"]
            .as_str()
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
            .unwrap_or_else(crate::store::hub_version)
    };
    let mut is_git_repo = false;
    let mut branch = String::new();
    let mut commit = String::new();
    if let Some(git_dir) = read_git_dir(&repo_root) {
        is_git_repo = true;
        if let Ok(head_raw) = fs::read_to_string(git_dir.join("HEAD")) {
            let head = head_raw.trim();
            if let Some(ref_name) = head.strip_prefix("ref:") {
                let r = ref_name.trim();
                branch = r
                    .strip_prefix("refs/heads/")
                    .unwrap_or(r)
                    .to_owned();
                commit = read_git_ref_commit(&git_dir, r);
            } else if head.len() >= 7 && head.bytes().all(|b| b.is_ascii_hexdigit()) {
                branch = "HEAD".to_owned();
                commit = head.chars().take(7).collect();
            }
        }
    }
    json!({
        "version": version,
        "displayVersion": format!("v{version}"),
        "isGitRepo": is_git_repo,
        "branch": branch,
        "commit": commit,
    })
}

fn invalidate_preflight_cache() {
    if let Ok(mut guard) = PREFLIGHT_CACHE.lock() {
        *guard = None;
    }
}

pub(super) fn cached_preflight(terms: &[V]) -> V {
    let (base_dir, repo_root) = current_dirs();
    let running_terms = terms
        .iter()
        .filter(|t| t["exited"].is_null() && t["hibernation"].is_null())
        .count();
    if let Ok(guard) = PREFLIGHT_CACHE.lock() {
        if let Some((at, ref cached_root, ref cached)) = *guard {
            if cached_root == &repo_root && at.elapsed() < PREFLIGHT_CACHE_TTL {
                let mut out = cached.clone();
                out["runningTerms"] = json!(running_terms);
                return out;
            }
        }
    }
    let fresh = preflight_info(&repo_root, &base_dir, terms);
    if let Ok(mut guard) = PREFLIGHT_CACHE.lock() {
        *guard = Some((Instant::now(), repo_root, fresh.clone()));
    }
    fresh
}

pub(super) fn preflight_info(repo_root: &Path, base_dir: &Path, terms: &[V]) -> V {
    let local = local_info(repo_root, base_dir);
    let is_git_repo = local["isGitRepo"].as_bool().unwrap_or(false);
    let branch = text(&local["branch"]).to_owned();
    let is_detached_head = local["isDetachedHead"].as_bool().unwrap_or(false);
    let running_terms = terms
        .iter()
        .filter(|t| t["exited"].is_null() && t["hibernation"].is_null())
        .count();
    let dirty = if is_git_repo {
        dirty_files(repo_root)
    } else {
        Vec::new()
    };
    let branch_warning = if is_detached_head {
        "현재 detached HEAD 상태입니다. 필요 시 업데이트 후 브랜치를 확인하세요.".to_owned()
    } else if !branch.is_empty() && branch != "main" && branch != "master" {
        format!("현재 '{branch}' 브랜치에서 실행 중입니다.")
    } else {
        String::new()
    };
    json!({
        "isGitRepo": is_git_repo,
        "branch": branch,
        "isDetachedHead": is_detached_head,
        "branchWarning": branch_warning,
        "versionMismatch": local["versionMismatch"],
        "runningTerms": running_terms,
        "ptySurvives": true,
        "activeGpuCount": 0,
        "atRisk": [],
        "dirtyFiles": dirty,
    })
}

pub(super) fn current_progress() -> V {
    PROGRESS.lock().map(|p| p.clone()).unwrap_or_else(|_| {
        json!({
            "active": false,
            "phase": "idle",
            "percent": 0,
            "message": "",
            "error": null,
            "startedAt": null,
        })
    })
}

fn set_progress(phase: &str, percent: u8, message: &str, error: Option<&str>, reset_start: bool) {
    if let Ok(mut p) = PROGRESS.lock() {
        let started_at = if reset_start {
            Some(now_iso())
        } else {
            p["startedAt"]
                .as_str()
                .map(str::to_owned)
                .or_else(|| (phase != "idle").then(now_iso))
        };
        *p = json!({
            "active": phase != "idle" && phase != "done" && phase != "error",
            "phase": phase,
            "percent": percent,
            "message": message,
            "error": error,
            "startedAt": started_at,
        });
    }
}

fn load_state_locked() -> Result<V, StatusCode> {
    let file = sessions::disk::File::open(FILE).map_err(|e| e.0)?;
    let v = file.read().map_err(|e| e.0)?.unwrap_or_else(|| json!({}));
    if !v.is_object() {
        return Err(StatusCode::SERVICE_UNAVAILABLE);
    }
    Ok(v)
}

fn save_state_with_locked<F>(mutate: F) -> Result<V, StatusCode>
where
    F: FnOnce(&mut V),
{
    let file = sessions::disk::File::open(FILE).map_err(|e| e.0)?;
    let mut v = file.read().map_err(|e| e.0)?.unwrap_or_else(|| json!({}));
    if !v.is_object() {
        return Err(StatusCode::SERVICE_UNAVAILABLE);
    }
    mutate(&mut v);
    file.save(&v).map_err(|e| e.0)?;
    Ok(v)
}

fn build_local_state(st: &V, local: &V, terms: &[V]) -> V {
    let mut out = view::get(st, false, terms);
    let local_ver = text(&local["version"]);
    let setting = policy(&st["policy"]).unwrap_or("ask");
    let target = &st["available"];
    let available = target.is_object()
        && compare_semver(text(&target["version"]), local_ver).is_gt();
    let pending = available && setting != "off" && st["skip"] != target["version"];
    let (running_hash, disk_hash, restart_pending) =
        crate::dashboard::home::integrity::binary_status();
    out["local"] = local.clone();
    out["available"] = if available { target.clone() } else { V::Null };
    out["pending"] = json!(pending);
    out["progress"] = current_progress();
    out["rollback"] = if st["rollback"].is_object() {
        st["rollback"].clone()
    } else {
        V::Null
    };
    out["restartPending"] = json!(restart_pending);
    out["runningHash"] = json!(running_hash);
    out["diskHash"] = json!(disk_hash);
    if st["audit"].is_object() {
        out["audit"] = st["audit"].clone();
    }
    out
}

fn is_setup_asset(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".exe") || lower.ends_with(".msi")
}

fn is_update_zip_asset(name: &str) -> bool {
    name.to_ascii_lowercase().ends_with(".zip")
}

fn is_checksum_asset(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".sha256")
        || lower.ends_with(".sha256sum")
        || lower == "sha256sums.txt"
}

fn is_manifest_asset(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower == "update-manifest.json" || lower.ends_with("-manifest.json")
}

fn asset_sha256(asset: &V) -> Option<String> {
    let digest = asset["digest"].as_str()?;
    let hex = digest
        .strip_prefix("sha256:")
        .or_else(|| digest.strip_prefix("SHA256:"))
        .unwrap_or(digest)
        .trim();
    if hex.len() == 64 && hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(hex.to_ascii_lowercase())
    } else {
        None
    }
}

fn asset_json(a: &V) -> V {
    let mut obj = json!({
        "name": a["name"].as_str().unwrap_or(""),
        "url": a["browser_download_url"].as_str().unwrap_or(""),
        "size": a["size"].as_u64().unwrap_or(0),
    });
    if let Some(sha) = asset_sha256(a) {
        obj["sha256"] = json!(sha);
    }
    obj
}

fn find_release_asset<'a>(
    assets: Option<&'a [V]>,
    pred: fn(&str) -> bool,
    prefer: fn(&str) -> bool,
) -> Option<&'a V> {
    let list = assets?;
    list.iter()
        .find(|a| {
            let n = a["name"].as_str().unwrap_or("");
            a["state"].as_str() == Some("uploaded") && pred(n) && prefer(n)
        })
        .or_else(|| {
            list.iter().find(|a| {
                let n = a["name"].as_str().unwrap_or("");
                a["state"].as_str() == Some("uploaded") && pred(n)
            })
        })
        .or_else(|| {
            list.iter().find(|a| {
                let n = a["name"].as_str().unwrap_or("");
                pred(n) && prefer(n)
            })
        })
        .or_else(|| list.iter().find(|a| pred(a["name"].as_str().unwrap_or(""))))
}

fn classify_release_assets(assets: Option<&Vec<V>>) -> V {
    let slice = assets.map(Vec::as_slice);
    let setup_raw = find_release_asset(slice, is_setup_asset, |n| {
        let l = n.to_ascii_lowercase();
        l.contains("setup") || l.contains("installer")
    });
    let update_raw = find_release_asset(slice, is_update_zip_asset, |n| {
        n.to_ascii_lowercase().contains("update")
    });
    let checksum_raw = find_release_asset(slice, is_checksum_asset, |n| {
        let l = n.to_ascii_lowercase();
        l.contains("update") || l.contains("setup")
    });
    let manifest_raw = find_release_asset(slice, is_manifest_asset, |n| {
        n.eq_ignore_ascii_case("update-manifest.json")
    });

    let desktop_asset = setup_raw.or(update_raw).map(asset_json);
    let update_asset = update_raw.map(asset_json);
    let checksum_asset = checksum_raw.map(asset_json);
    let manifest_asset = manifest_raw.map(asset_json);
    let primary_sha = update_raw
        .and_then(asset_sha256)
        .or_else(|| setup_raw.and_then(asset_sha256));

    json!({
        "desktopAsset": desktop_asset,
        "updateAsset": update_asset,
        "checksumAsset": checksum_asset,
        "manifestAsset": manifest_asset,
        "sha256": primary_sha,
        "checksum": primary_sha,
        "assetCount": assets.map_or(0, Vec::len),
    })
}

enum FetchOutcome {
    NotModified,
    None,
    Release(V),
}

async fn fetch_latest_from_github(repo: &str, force: bool) -> Result<FetchOutcome, String> {
    let base = std::env::var("HUB_UPDATE_API_BASE")
        .ok()
        .map(|s| s.trim().trim_end_matches('/').to_owned())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DEFAULT_API_BASE.to_owned());
    let url = format!("{base}/repos/{repo}/releases/latest");
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| format!("HTTP 클라이언트 생성 실패: {e}"))?;
    let mut req = client
        .get(&url)
        .header("User-Agent", "Agent-CLI-Hub")
        .header("Accept", "application/vnd.github+json");
    if !force {
        let cached = ETAG.lock().map(|e| e.clone()).unwrap_or_default();
        if !cached.is_empty() {
            req = req.header("If-None-Match", cached);
        }
    }
    let res = req
        .send()
        .await
        .map_err(|e| format!("GitHub 릴리즈 확인 실패: {e}"))?;
    let status = res.status();
    if status == reqwest::StatusCode::NOT_MODIFIED {
        return Ok(FetchOutcome::NotModified);
    }
    if status == reqwest::StatusCode::NOT_FOUND {
        return Ok(FetchOutcome::None);
    }
    if !status.is_success() {
        return Err(format!("GitHub 릴리즈 확인 실패 (HTTP {})", status.as_u16()));
    }
    if let Some(next_etag) = res
        .headers()
        .get(reqwest::header::ETAG)
        .and_then(|v| v.to_str().ok())
    {
        if !next_etag.is_empty() {
            if let Ok(mut guard) = ETAG.lock() {
                *guard = next_etag.to_owned();
            }
        }
    }
    let rel: V = res
        .json()
        .await
        .map_err(|e| format!("GitHub 릴리즈 응답 파싱 실패: {e}"))?;
    let tag = rel["tag_name"].as_str().unwrap_or("").trim().to_owned();
    if parse_semver(&tag).is_none() {
        let display = if tag.is_empty() { "(없음)" } else { &tag };
        return Err(format!("유효하지 않은 릴리즈 태그 형식입니다: {display}"));
    }
    let version = tag.strip_prefix(['v', 'V']).unwrap_or(&tag).to_owned();
    let classified = classify_release_assets(rel["assets"].as_array());
    Ok(FetchOutcome::Release(json!({
        "source": "release",
        "tag": tag,
        "version": version,
        "name": rel["name"].as_str().unwrap_or(&tag).trim(),
        "notes": rel["body"].as_str().unwrap_or("").trim(),
        "url": rel["html_url"].as_str().unwrap_or(""),
        "publishedAt": rel["published_at"].as_str().unwrap_or(""),
        "desktopAsset": classified["desktopAsset"].clone(),
        "updateAsset": classified["updateAsset"].clone(),
        "checksumAsset": classified["checksumAsset"].clone(),
        "manifestAsset": classified["manifestAsset"].clone(),
        "checksum": classified["checksum"].clone(),
        "sha256": classified["sha256"].clone(),
        "audit": {
            "checkedAt": now_iso(),
            "stage": "check",
            "scope": "release-metadata",
            "assetCount": classified["assetCount"].clone(),
            "hasSetupAsset": classified["desktopAsset"].is_object(),
            "hasUpdateAsset": classified["updateAsset"].is_object(),
            "hasChecksumAsset": classified["checksumAsset"].is_object(),
        },
    })))
}

async fn preflight_handler(State(h): State<Hub>, headers: HeaderMap) -> Reply {
    if let Err(reply) = require_local(&headers) {
        return reply;
    }
    let terms = h
        .host
        .display(&h.auth.token)
        .await
        .map(|(t, _)| t)
        .unwrap_or_default();
    let (base_dir, repo_root) = current_dirs();
    match tokio::task::spawn_blocking(move || {
        let mut info = preflight_info(&repo_root, &base_dir, &terms);
        let (running_hash, disk_hash, restart_pending) =
            crate::dashboard::home::integrity::binary_status();
        info["restartPending"] = json!(restart_pending);
        info["runningHash"] = json!(running_hash);
        info["diskHash"] = json!(disk_hash);
        if let Ok(mut guard) = PREFLIGHT_CACHE.lock() {
            *guard = Some((Instant::now(), repo_root, info.clone()));
        }
        info
    })
    .await
    {
        Ok(info) => (StatusCode::OK, Json(info)),
        Err(_) => json_err(StatusCode::SERVICE_UNAVAILABLE, ERR_IO),
    }
}

async fn check_handler(State(h): State<Hub>, headers: HeaderMap, body: Bytes) -> Reply {
    if let Err(reply) = require_local(&headers) {
        return reply;
    }
    let parsed = match parse_optional_json(&body) {
        Ok(v) => v,
        Err(reply) => return reply,
    };
    let force = parsed["force"] == true;
    let terms = h
        .host
        .display(&h.auth.token)
        .await
        .map(|(t, _)| t)
        .unwrap_or_default();
    let (base_dir, repo_root) = current_dirs();
    let local_res = tokio::task::spawn_blocking(move || local_info(&repo_root, &base_dir)).await;
    let Ok(local) = local_res else {
        return json_err(StatusCode::SERVICE_UNAVAILABLE, ERR_IO);
    };
    let repo = text(&local["repo"]).to_owned();
    let local_ver = text(&local["version"]).to_owned();
    let local_display = text(&local["displayVersion"]).to_owned();

    let checked_at = now_iso();
    let fetched = if repo.is_empty() {
        Err("GitHub 원격 저장소(origin)를 찾을 수 없습니다.".to_owned())
    } else {
        fetch_latest_from_github(&repo, force)
            .await
            .map(Some)
    };

    let saved = tokio::task::spawn_blocking(move || {
        let _lock = LOCK.lock().map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
        save_state_with_locked(|st| {
            st["checkedAt"] = json!(checked_at);
            match fetched {
                Err(err) => {
                    st["error"] = json!(err);
                }
                Ok(Some(FetchOutcome::NotModified)) => {
                    st["error"] = V::Null;
                    let keep = st["available"].is_object()
                        && compare_semver(text(&st["available"]["version"]), &local_ver).is_gt();
                    if !keep {
                        st["available"] = V::Null;
                    }
                }
                Ok(Some(FetchOutcome::None)) => {
                    st["error"] = V::Null;
                    st["available"] = V::Null;
                }
                Ok(Some(FetchOutcome::Release(mut latest))) => {
                    st["error"] = V::Null;
                    if latest["audit"].is_object() {
                        st["audit"] = latest["audit"].clone();
                    }
                    let latest_ver = text(&latest["version"]).to_owned();
                    if compare_semver(&latest_ver, &local_ver).is_gt() {
                        let found_at = if st["available"]["version"] == latest_ver {
                            st["available"]["foundAt"]
                                .as_str()
                                .map(str::to_owned)
                                .unwrap_or_else(now_iso)
                        } else {
                            now_iso()
                        };
                        latest["from"] = json!(local_display);
                        latest["foundAt"] = json!(found_at);
                        st["available"] = latest;
                    } else {
                        st["available"] = V::Null;
                    }
                }
                Ok(None) => {}
            }
        })
    })
    .await;

    match saved {
        Ok(Ok(st)) => (StatusCode::OK, Json(build_local_state(&st, &local, &terms))),
        _ => json_err(StatusCode::SERVICE_UNAVAILABLE, ERR_IO),
    }
}

async fn apply_handler(headers: HeaderMap, body: Bytes) -> Reply {
    if let Err(reply) = require_local(&headers) {
        return reply;
    }
    let parsed = match parse_optional_json(&body) {
        Ok(v) => v,
        Err(reply) => return reply,
    };
    let stash = parsed["stash"] == true;
    if RUNNING
        .compare_exchange(false, true, AtomicOrdering::SeqCst, AtomicOrdering::SeqCst)
        .is_err()
    {
        return json_err(StatusCode::CONFLICT, "업데이트가 이미 진행 중입니다.");
    }
    let _guard = RunningGuard;
    let (base_dir, repo_root) = current_dirs();
    let result = tokio::task::spawn_blocking(move || -> Reply {
        let st = {
            let Ok(_lock) = LOCK.lock() else {
                return json_err(StatusCode::SERVICE_UNAVAILABLE, ERR_IO);
            };
            match load_state_locked() {
                Ok(v) => v,
                Err(code) => return json_err(code, ERR_IO),
            }
        };
        let target = st["available"].clone();
        let tag = text(&target["tag"]).to_owned();
        if tag.is_empty() {
            return json_err(StatusCode::BAD_REQUEST, "설치할 새 릴리즈가 없습니다.");
        }
        let local = local_info(&repo_root, &base_dir);
        if local["isGitRepo"] != true {
            return json_err(
                StatusCode::BAD_REQUEST,
                "Git 저장소가 아니어서 자동 설치를 지원하지 않습니다.",
            );
        }
        let dirty = dirty_files(&repo_root);
        if !dirty.is_empty() && !stash {
            return (
                StatusCode::CONFLICT,
                Json(json!({
                    "ok": false,
                    "error": "로컬에 수정된 파일이 있습니다. 변경사항 임시 보관(stash)을 선택하거나 정리 후 다시 시도하세요.",
                    "dirtyFiles": dirty,
                })),
            );
        }

        let prev_commit = text(&local["fullCommit"]).to_owned();
        let prev_branch = text(&local["branch"]).to_owned();
        let prev_tag = text(&local["tag"]).to_owned();
        let prev_display = text(&local["displayVersion"]).to_owned();
        let on_branch = !prev_branch.is_empty() && prev_branch != "HEAD";

        set_progress("preflight", 10, "업데이트 사전 점검 중…", None, true);
        let mut stashed = false;
        let mut checked_out = false;
        let mut used_ff = false;

        let apply_res = (|| -> Result<(), String> {
            if !dirty.is_empty() && stash {
                set_progress(
                    "stash",
                    22,
                    "로컬 수정사항 임시 보관(git stash) 중…",
                    None,
                    false,
                );
                let msg = format!("hub-update-{}", chrono::Utc::now().timestamp_millis());
                git_run(&repo_root, &["stash", "push", "-u", "-m", &msg])?;
                stashed = true;
            }
            set_progress(
                "fetch",
                40,
                &format!("원격 릴리즈 태그({tag}) 커밋 가져오는 중…"),
                None,
                false,
            );
            git_run(&repo_root, &["fetch", "--tags", "--force", "origin"])?;
            let refspec = format!("refs/tags/{tag}:refs/tags/{tag}");
            let _ = git_run(&repo_root, &["fetch", "--force", "origin", &refspec]);

            set_progress("checkout", 60, &format!("{tag} 버전 적용 중…"), None, false);
            let can_ff = on_branch
                && !prev_commit.is_empty()
                && git_run(&repo_root, &["merge-base", "--is-ancestor", "HEAD", &tag]).is_ok();
            if can_ff {
                git_run(&repo_root, &["merge", "--ff-only", &tag])?;
                used_ff = true;
            } else {
                git_run(&repo_root, &["checkout", &tag])?;
            }
            checked_out = true;
            Ok(())
        })();

        if let Err(err) = apply_res {
            if checked_out && !prev_commit.is_empty() {
                if used_ff {
                    let _ = git_run(&repo_root, &["reset", "--hard", &prev_commit]);
                } else if on_branch {
                    let _ = git_run(&repo_root, &["checkout", &prev_branch]);
                } else {
                    let fallback = if prev_tag.is_empty() {
                        prev_commit.as_str()
                    } else {
                        prev_tag.as_str()
                    };
                    let _ = git_run(&repo_root, &["checkout", fallback]);
                }
            }
            if stashed {
                let _ = git_run(&repo_root, &["stash", "pop"]);
            }
            set_progress("error", 0, "업데이트 실패", Some(&err), false);
            return json_err(StatusCode::INTERNAL_SERVER_ERROR, err);
        }

        set_progress("save", 94, "업데이트 로그 저장 중…", None, false);
        invalidate_preflight_cache();
        let after_local = local_info(&repo_root, &base_dir);
        let after_dirty_count = dirty_files(&repo_root).len();
        let (running_hash, disk_hash, restart_pending) =
            crate::dashboard::home::integrity::binary_status();
        let audit = json!({
            "stage": "apply",
            "scope": "git-worktree",
            "updatedAt": now_iso(),
            "beforeCommit": text(&local["commit"]),
            "afterCommit": text(&after_local["commit"]),
            "beforeDirtyCount": dirty.len(),
            "afterDirtyCount": after_dirty_count,
            "stashed": stashed,
            "usedFastForward": used_ff,
            "restartPending": restart_pending,
            "runningHash": running_hash,
            "diskHash": disk_hash,
        });
        let saved = {
            let Ok(_lock) = LOCK.lock() else {
                set_progress("error", 0, "업데이트 상태 저장 실패", Some(ERR_IO), false);
                return json_err(StatusCode::SERVICE_UNAVAILABLE, ERR_IO);
            };
            save_state_with_locked(|next| {
                next["rollback"] = if !prev_commit.is_empty() {
                    json!({
                        "commit": prev_commit,
                        "branch": if on_branch { prev_branch.as_str() } else { "" },
                        "tag": prev_tag,
                        "version": prev_display,
                        "savedAt": now_iso(),
                    })
                } else {
                    V::Null
                };
                next["audit"] = audit.clone();
                next["postUpdateNote"] = json!({
                    "version": tag,
                    "previousVersion": prev_display,
                    "name": target["name"].as_str().unwrap_or(&tag),
                    "notes": target["notes"].as_str().unwrap_or(""),
                    "url": target["url"].as_str().unwrap_or(""),
                    "desktopAsset": target["desktopAsset"].clone(),
                    "updateAsset": target["updateAsset"].clone(),
                    "checksumAsset": target["checksumAsset"].clone(),
                    "manifestAsset": target["manifestAsset"].clone(),
                    "checksum": target["checksum"].clone(),
                    "sha256": target["sha256"].clone(),
                    "versionMismatch": after_local["versionMismatch"].clone(),
                    "detachedHead": after_local["isDetachedHead"].clone(),
                    "stashed": stashed,
                    "audit": audit.clone(),
                    "updatedAt": now_iso(),
                });
                next["available"] = V::Null;
                next["skip"] = V::Null;
                next["error"] = V::Null;
            })
        };
        if saved.is_err() {
            set_progress("error", 0, "업데이트 상태 저장 실패", Some(ERR_IO), false);
            return json_err(StatusCode::SERVICE_UNAVAILABLE, ERR_IO);
        }
        set_progress(
            "done",
            100,
            &format!("{tag} 업데이트 완료. 서버 재연결 대기 중…"),
            None,
            false,
        );
        (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "version": tag,
                "restartPending": restart_pending,
                "runningHash": running_hash,
                "diskHash": disk_hash,
                "audit": audit,
            })),
        )
    })
    .await;

    result.unwrap_or_else(|_| json_err(StatusCode::SERVICE_UNAVAILABLE, ERR_IO))
}

async fn rollback_handler(headers: HeaderMap) -> Reply {
    if let Err(reply) = require_local(&headers) {
        return reply;
    }
    if RUNNING
        .compare_exchange(false, true, AtomicOrdering::SeqCst, AtomicOrdering::SeqCst)
        .is_err()
    {
        return json_err(StatusCode::CONFLICT, "다른 업데이트 작업이 진행 중입니다.");
    }
    let _guard = RunningGuard;
    let (base_dir, repo_root) = current_dirs();
    let result = tokio::task::spawn_blocking(move || -> Reply {
        let st = {
            let Ok(_lock) = LOCK.lock() else {
                return json_err(StatusCode::SERVICE_UNAVAILABLE, ERR_IO);
            };
            match load_state_locked() {
                Ok(v) => v,
                Err(code) => return json_err(code, ERR_IO),
            }
        };
        let rb = st["rollback"].clone();
        let rb_commit = text(&rb["commit"]).to_owned();
        if rb_commit.is_empty() {
            return json_err(
                StatusCode::BAD_REQUEST,
                "되돌릴 이전 버전 정보가 없습니다.",
            );
        }
        let local = local_info(&repo_root, &base_dir);
        if local["isGitRepo"] != true {
            return json_err(StatusCode::BAD_REQUEST, "Git 저장소가 아닙니다.");
        }
        let dirty = dirty_files(&repo_root);
        if !dirty.is_empty() {
            return (
                StatusCode::CONFLICT,
                Json(json!({
                    "ok": false,
                    "error": "로컬에 수정된 파일이 있어 롤백할 수 없습니다. 변경사항을 정리 후 시도하세요.",
                    "dirtyFiles": dirty,
                })),
            );
        }

        let rb_branch = text(&rb["branch"]).to_owned();
        let rb_tag = text(&rb["tag"]).to_owned();
        let short_commit: String = rb_commit.chars().take(7).collect();
        let rb_label = rb["version"]
            .as_str()
            .filter(|s| !s.is_empty())
            .unwrap_or(&short_commit)
            .to_owned();
        let prev_display = text(&local["displayVersion"]).to_owned();

        set_progress(
            "rollback",
            35,
            &format!("이전 버전({rb_label})으로 되돌리는 중…"),
            None,
            true,
        );
        let rb_res = if !rb_branch.is_empty() && rb_branch != "HEAD" {
            git_run(&repo_root, &["checkout", &rb_branch])
                .and_then(|_| git_run(&repo_root, &["reset", "--hard", &rb_commit]))
        } else {
            let target = if rb_tag.is_empty() {
                rb_commit.as_str()
            } else {
                rb_tag.as_str()
            };
            git_run(&repo_root, &["checkout", target])
        };
        if let Err(err) = rb_res {
            set_progress("error", 0, "롤백 실패", Some(&err), false);
            return json_err(StatusCode::INTERNAL_SERVER_ERROR, err);
        }

        invalidate_preflight_cache();
        let after_local = local_info(&repo_root, &base_dir);
        let (running_hash, disk_hash, restart_pending) =
            crate::dashboard::home::integrity::binary_status();
        let audit = json!({
            "stage": "rollback",
            "scope": "git-worktree",
            "updatedAt": now_iso(),
            "beforeCommit": text(&local["commit"]),
            "afterCommit": text(&after_local["commit"]),
            "restartPending": restart_pending,
            "runningHash": running_hash,
            "diskHash": disk_hash,
        });
        let saved = {
            let Ok(_lock) = LOCK.lock() else {
                set_progress("error", 0, "롤백 상태 저장 실패", Some(ERR_IO), false);
                return json_err(StatusCode::SERVICE_UNAVAILABLE, ERR_IO);
            };
            save_state_with_locked(|next| {
                next["rollback"] = V::Null;
                next["audit"] = audit.clone();
                next["postUpdateNote"] = json!({
                    "version": rb_label,
                    "previousVersion": prev_display,
                    "name": format!("{rb_label} (롤백 완료)"),
                    "notes": "이전 버전으로 복구되었습니다.",
                    "audit": audit.clone(),
                    "updatedAt": now_iso(),
                });
            })
        };
        if saved.is_err() {
            set_progress("error", 0, "롤백 상태 저장 실패", Some(ERR_IO), false);
            return json_err(StatusCode::SERVICE_UNAVAILABLE, ERR_IO);
        }
        set_progress("done", 100, "이전 버전으로 복구되었습니다.", None, false);
        (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "restartPending": restart_pending,
                "runningHash": running_hash,
                "diskHash": disk_hash,
                "audit": audit,
            })),
        )
    })
    .await;

    result.unwrap_or_else(|_| json_err(StatusCode::SERVICE_UNAVAILABLE, ERR_IO))
}

pub(crate) fn router() -> Router<Hub> {
    Router::new()
        .route("/api/system/update/preflight", get(preflight_handler))
        .route("/api/system/update/check", post(check_handler))
        .route("/api/system/update/apply", post(apply_handler))
        .route("/api/system/update/rollback", post(rollback_handler))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_semver_cases() {
        assert_eq!(
            parse_semver("1.2.3"),
            Some(Semver {
                major: 1,
                minor: 2,
                patch: 3,
                pre: vec![],
            })
        );
        assert_eq!(
            parse_semver(" v2.10.0 "),
            Some(Semver {
                major: 2,
                minor: 10,
                patch: 0,
                pre: vec![],
            })
        );
        assert_eq!(
            parse_semver("V3.4.5-alpha.1+build.42"),
            Some(Semver {
                major: 3,
                minor: 4,
                patch: 5,
                pre: vec!["alpha".into(), "1".into()],
            })
        );
        assert_eq!(
            parse_semver("1.0.0+20261229"),
            Some(Semver {
                major: 1,
                minor: 0,
                patch: 0,
                pre: vec![],
            })
        );
        assert_eq!(parse_semver(""), None);
        assert_eq!(parse_semver("1.2"), None);
        assert_eq!(parse_semver("1.2.3.4"), None);
        assert_eq!(parse_semver("1.2.3-"), None);
        assert_eq!(parse_semver("1.2.3+"), None);
        assert_eq!(parse_semver("+1.2.3"), None);
        assert_eq!(parse_semver("latest"), None);
    }

    #[test]
    fn compare_semver_cases() {
        assert_eq!(compare_semver("1.2.3", "1.2.3"), Ordering::Equal);
        assert_eq!(compare_semver("v1.2.3", "1.2.3+build"), Ordering::Equal);
        assert_eq!(compare_semver("2.0.0", "1.9.9"), Ordering::Greater);
        assert_eq!(compare_semver("1.10.0", "1.2.0"), Ordering::Greater);
        assert_eq!(compare_semver("1.2.4", "1.2.3"), Ordering::Greater);
        assert_eq!(compare_semver("1.0.0", "1.0.0-alpha"), Ordering::Greater);
        assert_eq!(compare_semver("1.0.0-alpha", "1.0.0"), Ordering::Less);
        assert_eq!(
            compare_semver("1.0.0-1", "1.0.0-alpha"),
            Ordering::Less
        );
        assert_eq!(
            compare_semver("1.0.0-alpha.2", "1.0.0-alpha.10"),
            Ordering::Less
        );
        assert_eq!(
            compare_semver("1.0.0-alpha", "1.0.0-beta"),
            Ordering::Less
        );
        assert_eq!(
            compare_semver("1.0.0-alpha", "1.0.0-alpha.1"),
            Ordering::Less
        );
    }

    #[test]
    fn parse_github_repo_cases() {
        assert_eq!(
            parse_github_repo("https://github.com/owner/agent-cli-hub.git"),
            Some("owner/agent-cli-hub".into())
        );
        assert_eq!(
            parse_github_repo("https://github.com/owner/agent-cli-hub/"),
            Some("owner/agent-cli-hub".into())
        );
        assert_eq!(
            parse_github_repo("git@github.com:owner/my_repo.js.git"),
            Some("owner/my_repo.js".into())
        );
        assert_eq!(
            parse_github_repo("https://gitlab.com/owner/repo.git"),
            None
        );
        assert_eq!(parse_github_repo(""), None);
    }

    #[test]
    fn preflight_info_clean_and_dirty_repo() {
        let dir = tempfile::tempdir().expect("tempdir");
        let root = dir.path();
        fs::write(root.join("VERSION"), "1.2.3\n").expect("write VERSION");
        git_run(root, &["init"]).expect("git init");
        git_run(root, &["config", "user.email", "test@example.com"]).expect("git email");
        git_run(root, &["config", "user.name", "Test"]).expect("git name");
        git_run(root, &["add", "VERSION"]).expect("git add");
        git_run(root, &["commit", "-m", "init"]).expect("git commit");

        let clean = preflight_info(root, root, &[]);
        assert_eq!(clean["isGitRepo"], true);
        assert_eq!(clean["dirtyFiles"], json!([]));
        assert_eq!(clean["ptySurvives"], true);
        assert_eq!(clean["activeGpuCount"], 0);
        assert_eq!(clean["atRisk"], json!([]));

        fs::write(root.join("dirty.txt"), "change").expect("write dirty");
        let dirty = preflight_info(root, root, &[]);
        let list = dirty["dirtyFiles"].as_array().expect("dirtyFiles array");
        assert_eq!(list.len(), 1);
        assert!(list[0].as_str().unwrap_or("").contains("dirty.txt"));
    }

    #[test]
    fn classify_release_assets_distinguishes_setup_zip_and_checksum() {
        let assets = vec![
            json!({
                "name": "Agent-CLI-Hub-Setup.exe",
                "browser_download_url": "https://github.com/o/r/releases/download/v1.0.0/Agent-CLI-Hub-Setup.exe",
                "size": 1000,
                "state": "uploaded",
            }),
            json!({
                "name": "Agent-CLI-Hub-Update-1.0.0.zip",
                "browser_download_url": "https://github.com/o/r/releases/download/v1.0.0/Agent-CLI-Hub-Update-1.0.0.zip",
                "size": 500,
                "state": "uploaded",
                "digest": "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
            }),
            json!({
                "name": "Agent-CLI-Hub-Update-1.0.0.zip.sha256",
                "browser_download_url": "https://github.com/o/r/releases/download/v1.0.0/Agent-CLI-Hub-Update-1.0.0.zip.sha256",
                "size": 90,
                "state": "uploaded",
            }),
            json!({
                "name": "update-manifest.json",
                "browser_download_url": "https://github.com/o/r/releases/download/v1.0.0/update-manifest.json",
                "size": 250,
                "state": "uploaded",
            }),
        ];
        let out = classify_release_assets(Some(&assets));
        assert_eq!(out["desktopAsset"]["name"], "Agent-CLI-Hub-Setup.exe");
        assert_eq!(out["updateAsset"]["name"], "Agent-CLI-Hub-Update-1.0.0.zip");
        assert_eq!(out["checksumAsset"]["name"], "Agent-CLI-Hub-Update-1.0.0.zip.sha256");
        assert_eq!(out["manifestAsset"]["name"], "update-manifest.json");
        assert_eq!(
            out["sha256"],
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
        );
        assert_eq!(out["assetCount"], 4);
    }
}
