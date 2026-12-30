use super::*;
use axum::{Router, http::HeaderMap, routing::post};
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use regex::Regex;
use reqwest::{
    Client, Url,
    header::{AUTHORIZATION, CONTENT_TYPE},
};
use std::{
    collections::HashMap,
    ffi::OsString,
    fs,
    io::{Read, Write},
    process::{Child, Command, Stdio},
    sync::{Arc, LazyLock, mpsc},
    thread,
};
use tempfile::NamedTempFile;

const ERR_LOCAL: &str = "허브 PC에서만 변경할 수 있습니다.";
const COLAB_FLOW_TTL: Duration = Duration::from_secs(5 * 60);
const COLAB_AUTH_URL_TIMEOUT: Duration = Duration::from_secs(12);
const COLAB_CODE_TIMEOUT: Duration = Duration::from_secs(30);
const PIP_INSTALL_TIMEOUT: Duration = Duration::from_secs(180);
const MAX_CMD_OUTPUT: usize = 256 * 1024;
const DEFAULT_OAUTH_URL: &str = "https://oauth2.googleapis.com/token";
const DEFAULT_BQ_BASE: &str = "https://bigquery.googleapis.com";
const KEYRING_DELETE_SCRIPT: &str =
    "import keyring\ntry:\n keyring.delete_password(\"google-colab-cli\",\"oauth_token\")\nexcept Exception:\n pass";
const KEYRING_READ_SCRIPT: &str =
    "import keyring, sys\nv = keyring.get_password(\"google-colab-cli\",\"oauth_token\")\nif v: sys.stdout.write(v)";

const URI_COMPONENT_ENCODE_SET: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'!')
    .remove(b'~')
    .remove(b'*')
    .remove(b'\'')
    .remove(b'(')
    .remove(b')');

struct PendingColabFlow {
    email: String,
    child: Child,
    output: Arc<Mutex<String>>,
    created_at: Instant,
}

static PENDING_COLAB_FLOWS: LazyLock<Mutex<HashMap<String, PendingColabFlow>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

static COLAB_AUTH_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)https://accounts\.google\.com/o/oauth2/auth\S+").unwrap());

fn forbidden() -> Reply {
    (
        StatusCode::FORBIDDEN,
        Json(json!({ "ok": false, "error": ERR_LOCAL })),
    )
}

fn bad(msg: impl Into<String>) -> Reply {
    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "ok": false, "error": msg.into() })),
    )
}

fn round2(v: f64) -> f64 {
    let r = (v * 100.0).round() / 100.0;
    if r == 0.0 { 0.0 } else { r }
}

fn home_dir() -> Option<PathBuf> {
    if cfg!(windows) {
        env::var_os("USERPROFILE")
            .filter(|v| !v.is_empty())
            .or_else(|| env::var_os("HOME").filter(|v| !v.is_empty()))
    } else {
        env::var_os("HOME")
            .filter(|v| !v.is_empty())
            .or_else(|| env::var_os("USERPROFILE").filter(|v| !v.is_empty()))
    }
    .map(PathBuf::from)
}

fn is_python_version_dir(name: &str) -> bool {
    let bytes = name.as_bytes();
    bytes.len() > 6
        && bytes[..6].eq_ignore_ascii_case(b"python")
        && bytes[6].is_ascii_digit()
}

fn collect_python_scripts_dirs(root: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    let mut dirs = Vec::new();
    for entry in entries.flatten() {
        if !entry.file_type().is_ok_and(|t| t.is_dir()) {
            continue;
        }
        let name = entry.file_name();
        if name.to_str().is_some_and(is_python_version_dir) {
            dirs.push(entry.path().join("Scripts"));
        }
    }
    dirs.sort();
    out.extend(dirs);
}

fn find_python_script_exe_with_env(
    name: &str,
    app_data: Option<PathBuf>,
    local_app_data: Option<PathBuf>,
    home: Option<PathBuf>,
    path_var: Option<OsString>,
) -> String {
    if name.is_empty() || name.contains(['/', '\\']) {
        return name.to_owned();
    }
    let exts: &[&str] = if cfg!(windows) {
        &[".exe", ".cmd", ""]
    } else {
        &[""]
    };
    let mut dirs = Vec::new();
    if cfg!(windows) {
        let app = app_data.or_else(|| home.as_ref().map(|h| h.join("AppData").join("Roaming")));
        let local = local_app_data
            .or_else(|| home.as_ref().map(|h| h.join("AppData").join("Local")));
        if let Some(p) = app {
            collect_python_scripts_dirs(&p.join("Python"), &mut dirs);
        }
        if let Some(p) = local {
            collect_python_scripts_dirs(&p.join("Programs").join("Python"), &mut dirs);
        }
    } else if let Some(h) = home {
        dirs.push(h.join(".local").join("bin"));
    }
    if let Some(raw_path) = path_var {
        dirs.extend(env::split_paths(&raw_path).filter(|p| p.is_absolute()));
    }
    for dir in dirs {
        for ext in exts {
            let cand = dir.join(format!("{name}{ext}"));
            if crate::history::files::plain(&cand).is_some_and(|m| m.is_file()) {
                return cand.to_string_lossy().into_owned();
            }
        }
    }
    name.to_owned()
}

pub(crate) fn find_python_script_exe(name: &str) -> String {
    find_python_script_exe_with_env(
        name,
        env::var_os("APPDATA").filter(|v| !v.is_empty()).map(PathBuf::from),
        env::var_os("LOCALAPPDATA")
            .filter(|v| !v.is_empty())
            .map(PathBuf::from),
        home_dir(),
        env::var_os("PATH"),
    )
}

fn first_finite(obj: &V, keys: &[&str]) -> Option<f64> {
    let val = keys.iter().find_map(|k| obj.get(*k).filter(|v| !v.is_null()))?;
    let n = val
        .as_f64()
        .or_else(|| val.as_str().and_then(|s| s.trim().parse::<f64>().ok()))?;
    n.is_finite().then_some(n)
}

#[allow(dead_code)]
pub(crate) fn parse_ccu_info_payload(raw: &str) -> Option<V> {
    let cleaned = raw.strip_prefix(")]}'").map_or(raw, str::trim_start);
    let obj: V = serde_json::from_str(cleaned).ok()?;
    let bal = first_finite(&obj, &["currentBalance", "balance", "computeUnitsBalance"])?;
    let rate = first_finite(&obj, &["consumptionRateHourly", "burnRate", "hourlyRate"]);
    Some(json!({
        "balance": round2(bal),
        "burnRate": rate.map(round2),
    }))
}

#[allow(dead_code)]
pub(crate) fn is_valid_bq_table(table: &str) -> bool {
    let s = table.trim();
    !s.is_empty()
        && s.contains('.')
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'-'))
}

#[allow(dead_code)]
pub(crate) async fn exchange_adc_refresh_token(adc: &V, oauth_url: Option<&str>) -> Option<String> {
    let client_id = adc["client_id"].as_str().filter(|s| !s.is_empty())?;
    let client_secret = adc["client_secret"].as_str().filter(|s| !s.is_empty())?;
    let refresh_token = adc["refresh_token"].as_str().filter(|s| !s.is_empty())?;
    let mut url_builder = Url::parse("http://localhost").ok()?;
    url_builder
        .query_pairs_mut()
        .append_pair("client_id", client_id)
        .append_pair("client_secret", client_secret)
        .append_pair("refresh_token", refresh_token)
        .append_pair("grant_type", "refresh_token");
    let form_body = url_builder.query()?.to_owned();
    let client = Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .ok()?;
    let res = client
        .post(oauth_url.unwrap_or(DEFAULT_OAUTH_URL))
        .header(CONTENT_TYPE, "application/x-www-form-urlencoded")
        .body(form_body)
        .send()
        .await
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    let data: V = res.json().await.ok()?;
    data["access_token"]
        .as_str()
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
}

fn bq_cell_f64(v: &V) -> f64 {
    v.as_f64()
        .or_else(|| v.as_str().and_then(|s| s.trim().parse::<f64>().ok()))
        .filter(|n| n.is_finite())
        .unwrap_or(0.0)
}

#[allow(dead_code)]
pub(crate) async fn query_bigquery_credits(
    token: &str,
    project_id: &str,
    bq_table: &str,
    monthly_usd: f64,
    bq_base: Option<&str>,
) -> std::result::Result<V, String> {
    let proj = project_id.trim();
    if token.trim().is_empty() || proj.is_empty() || !is_valid_bq_table(bq_table) {
        return Err("유효한 BigQuery 설정이 필요합니다.".to_owned());
    }
    let safe_proj = utf8_percent_encode(proj, URI_COMPONENT_ENCODE_SET).to_string();
    let base = bq_base.unwrap_or(DEFAULT_BQ_BASE).trim_end_matches('/');
    let endpoint = format!("{base}/bigquery/v2/projects/{safe_proj}/queries");
    let sql = format!(
        "SELECT IFNULL(SUM(cost), 0) AS gross_cost, IFNULL(SUM((SELECT IFNULL(SUM(c.amount), 0) FROM UNNEST(credits) c)), 0) AS credit_offset FROM `{}` WHERE invoice.month = FORMAT_DATE('%Y%m', CURRENT_DATE())",
        bq_table.trim()
    );
    let client = Client::builder()
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|e| format!("BigQuery 클라이언트 초기화 실패: {e}"))?;
    let res = client
        .post(&endpoint)
        .header(AUTHORIZATION, format!("Bearer {token}"))
        .header(CONTENT_TYPE, "application/json")
        .json(&json!({ "query": sql, "useLegacySql": false, "timeoutMs": 10000 }))
        .send()
        .await
        .map_err(|e| format!("BigQuery 요청 실패: {e}"))?;
    let status = res.status();
    if !status.is_success() {
        let err_txt = res.text().await.unwrap_or_default();
        let snippet: String = err_txt.chars().take(120).collect();
        return Err(if snippet.is_empty() {
            format!("BigQuery HTTP {}", status.as_u16())
        } else {
            format!("BigQuery HTTP {}: {snippet}", status.as_u16())
        });
    }
    let data: V = res
        .json()
        .await
        .map_err(|e| format!("BigQuery 응답 파싱 실패: {e}"))?;
    let row = &data["rows"][0]["f"];
    let gross_cost = bq_cell_f64(&row[0]["v"]);
    let credit_offset = bq_cell_f64(&row[1]["v"]);
    let effective = if credit_offset != 0.0 {
        credit_offset
    } else {
        gross_cost
    };
    let used_usd = round2(effective.abs());
    let grant = if monthly_usd.is_finite() && monthly_usd > 0.0 {
        monthly_usd
    } else {
        0.0
    };
    let remaining_usd = (grant > 0.0).then(|| round2((grant - used_usd).max(0.0)));
    Ok(json!({
        "source": "bigquery",
        "monthlyUsd": grant,
        "usedUsd": used_usd,
        "remainingUsd": remaining_usd,
        "grossCost": round2(gross_cost),
    }))
}

fn sanitize_email_key(raw: &str) -> String {
    raw.trim()
        .to_ascii_lowercase()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '@' | '+' | '-') {
                c
            } else {
                '_'
            }
        })
        .collect()
}

fn write_json_atomic(dest: &Path, data: &V) -> std::result::Result<(), String> {
    let parent = dest
        .parent()
        .ok_or_else(|| "저장 경로를 확인할 수 없습니다.".to_owned())?;
    fs::create_dir_all(parent).map_err(|e| format!("프로필 폴더 생성 실패: {e}"))?;
    let bytes = serde_json::to_vec_pretty(data).map_err(|e| format!("JSON 직렬화 실패: {e}"))?;
    let mut tmp =
        NamedTempFile::new_in(parent).map_err(|e| format!("임시 파일 생성 실패: {e}"))?;
    tmp.write_all(&bytes)
        .map_err(|e| format!("파일 쓰기 실패: {e}"))?;
    tmp.as_file()
        .sync_all()
        .map_err(|e| format!("파일 동기화 실패: {e}"))?;
    tmp.persist(dest)
        .map_err(|e| format!("파일 저장 실패: {}", e.error))?;
    Ok(())
}

pub(crate) fn save_adc_json(
    data_dir: &Path,
    raw_email: &str,
    raw_content: &V,
) -> std::result::Result<String, String> {
    let key = email(raw_email)
        .ok_or_else(|| "유효한 Google 계정 이메일이 필요합니다.".to_owned())?;
    let parsed: V = match raw_content {
        V::String(s) => serde_json::from_str(s)
            .map_err(|_| "올바른 JSON 형식의 ADC 파일이 아닙니다.".to_owned())?,
        V::Object(_) => raw_content.clone(),
        _ => return Err("올바른 JSON 형식의 ADC 파일이 아닙니다.".to_owned()),
    };
    let has_client_id = parsed["client_id"]
        .as_str()
        .is_some_and(|s| !s.trim().is_empty());
    let has_refresh_token = parsed["refresh_token"]
        .as_str()
        .is_some_and(|s| !s.trim().is_empty());
    if !parsed.is_object() || !has_client_id || !has_refresh_token {
        return Err("ADC 파일에 client_id 및 refresh_token 항목이 필요합니다.".to_owned());
    }
    let sanitized = sanitize_email_key(&key);
    let dest = data_dir
        .join("google-profiles")
        .join(&sanitized)
        .join("adc.json");
    write_json_atomic(&dest, &parsed)?;
    Ok(sanitized)
}

fn hide_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
    }
}

struct CmdOutput {
    ok: bool,
    stdout: String,
    stderr: String,
}

fn spawn_bounded_reader<R: Read + Send + 'static>(mut reader: R) -> thread::JoinHandle<String> {
    thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = reader.by_ref().take(MAX_CMD_OUTPUT as u64).read_to_end(&mut buf);
        // Drain any remaining bytes so the child process does not block on a full pipe.
        let mut sink = [0u8; 4096];
        while let Ok(n) = reader.read(&mut sink) {
            if n == 0 {
                break;
            }
        }
        String::from_utf8_lossy(&buf).into_owned()
    })
}

fn run_cmd_timeout(program: &str, args: &[&str], timeout: Duration) -> CmdOutput {
    let mut cmd = Command::new(program);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    hide_window(&mut cmd);
    let Ok(mut child) = cmd.spawn() else {
        return CmdOutput {
            ok: false,
            stdout: String::new(),
            stderr: format!("{program} 실행 실패"),
        };
    };
    let out_handle = child.stdout.take().map(spawn_bounded_reader);
    let err_handle = child.stderr.take().map(spawn_bounded_reader);
    let deadline = Instant::now() + timeout;
    let ok = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status.success(),
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    break false;
                }
                thread::sleep(Duration::from_millis(50));
            }
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                break false;
            }
        }
    };
    let stdout = out_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();
    let stderr = err_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();
    CmdOutput { ok, stdout, stderr }
}

fn tail_detail(stdout: &str, stderr: &str) -> String {
    let raw = if !stderr.trim().is_empty() {
        stderr
    } else {
        stdout
    };
    let lines: Vec<&str> = raw
        .trim()
        .lines()
        .filter(|l| !l.trim().is_empty())
        .collect();
    let start = lines.len().saturating_sub(3);
    lines[start..].join(" ").chars().take(220).collect()
}

fn prune_expired_colab_flows(map: &mut HashMap<String, PendingColabFlow>) {
    let expired: Vec<String> = map
        .iter()
        .filter(|(_, flow)| flow.created_at.elapsed() >= COLAB_FLOW_TTL)
        .map(|(k, _)| k.clone())
        .collect();
    for k in expired {
        if let Some(mut flow) = map.remove(&k) {
            let _ = flow.child.kill();
            let _ = flow.child.wait();
        }
    }
}

fn spawn_output_collector<R: Read + Send + 'static>(
    mut reader: R,
    shared: Arc<Mutex<String>>,
    tx: mpsc::Sender<()>,
) {
    thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let chunk = String::from_utf8_lossy(&buf[..n]);
                    if let Ok(mut s) = shared.lock() {
                        if s.len() < MAX_CMD_OUTPUT {
                            let mut used = s.len();
                            for ch in chunk.chars() {
                                let len = ch.len_utf8();
                                if used + len > MAX_CMD_OUTPUT {
                                    break;
                                }
                                s.push(ch);
                                used += len;
                            }
                        }
                    }
                    let _ = tx.send(());
                }
            }
        }
    });
}

fn generate_flow_id() -> String {
    let mut bytes = [0u8; 6];
    if getrandom::fill(&mut bytes).is_ok() {
        let hex: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
        return format!("colab-{}-{hex}", crate::usage::millis());
    }
    format!("colab-{}", crate::usage::millis())
}

async fn post_adc(headers: HeaderMap, Json(body): Json<V>) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let raw_email = text(&body["email"]).to_owned();
    let raw_content = body
        .get("content")
        .or_else(|| body.get("adc"))
        .cloned()
        .unwrap_or(V::Null);
    let result = tokio::task::spawn_blocking(move || {
        let cwd = env::current_dir().map_err(|_| "저장 경로를 확인할 수 없습니다.".to_owned())?;
        let key = save_adc_json(&cwd.join("data"), &raw_email, &raw_content)?;
        let cfg_all = policy::load(CONFIG).unwrap_or_else(|| json!({}).into());
        let cfg = config::view(&key, &cfg_all[&key]);
        Ok::<V, String>(json!({ "ok": true, "config": cfg }))
    })
    .await
    .unwrap_or_else(|_| Err("ADC 저장 작업이 중단되었습니다.".to_owned()));
    match result {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err(msg) => bad(msg),
    }
}

async fn post_install(headers: HeaderMap, Json(body): Json<V>) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let tool = text(&body["tool"]).trim().to_ascii_lowercase();
    let (pkg, label) = match tool.as_str() {
        "colab" => ("google-colab-cli", "Google Colab CLI"),
        "gflow" => ("gflow-cli", "gflow-cli (Flow)"),
        _ => return bad("지원하지 않는 도구입니다."),
    };
    let result = tokio::task::spawn_blocking(move || {
        let out = run_cmd_timeout(
            "python",
            &["-m", "pip", "install", "--user", pkg],
            PIP_INSTALL_TIMEOUT,
        );
        let tools = cli();
        if !out.ok {
            let detail = tail_detail(&out.stdout, &out.stderr);
            return Err(if detail.is_empty() {
                format!("{label} 설치 실패")
            } else {
                format!("{label} 설치 실패: {detail}")
            });
        }
        Ok::<V, String>(json!({ "ok": true, "tool": tool, "cli": tools }))
    })
    .await
    .unwrap_or_else(|_| Err("도구 설치 작업이 중단되었습니다.".to_owned()));
    match result {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err(msg) => bad(msg),
    }
}

async fn post_connect(headers: HeaderMap, Json(body): Json<V>) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let Some(key) = email(text(&body["email"])).filter(|s| !s.starts_with('-')) else {
        return bad("유효한 Google 계정 이메일이 필요합니다.");
    };
    let target = text(&body["target"]).trim().to_ascii_lowercase();
    match target.as_str() {
        "gflow" => {
            let result = tokio::task::spawn_blocking(move || {
                let gflow_cmd = find_python_script_exe("gflow");
                let cfg_all = policy::load(CONFIG).unwrap_or_else(|| json!({}).into());
                let configured_profile = text(&cfg_all[&key]["gflowProfile"]).trim();
                let profile = if configured_profile.is_empty() {
                    key.clone()
                } else {
                    configured_profile.to_owned()
                };
                let _ = run_cmd_timeout(
                    &gflow_cmd,
                    &["auth", "logout", "--profile", &profile],
                    Duration::from_secs(8),
                );
                #[cfg(windows)]
                let spawn_res = Command::new("cmd.exe")
                    .args([
                        "/c",
                        "start",
                        "Flow Login",
                        &gflow_cmd,
                        "auth",
                        "login",
                        "--browser",
                        "chrome",
                        "--profile",
                        &profile,
                        "--account",
                        &key,
                    ])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn();
                #[cfg(not(windows))]
                let spawn_res = Command::new(&gflow_cmd)
                    .args([
                        "auth",
                        "login",
                        "--browser",
                        "chrome",
                        "--profile",
                        &profile,
                        "--account",
                        &key,
                    ])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn();
                spawn_res.map_err(|e| format!("gflow 로그인 실행 실패: {e}"))?;
                Ok::<V, String>(json!({
                    "ok": true,
                    "target": "gflow",
                    "email": key,
                    "mode": "browser-window",
                }))
            })
            .await
            .unwrap_or_else(|_| Err("gflow 연결 작업이 중단되었습니다.".to_owned()));
            match result {
                Ok(v) => (StatusCode::OK, Json(v)),
                Err(msg) => bad(msg),
            }
        }
        "colab" => {
            let result = tokio::task::spawn_blocking(move || {
                if let Ok(mut map) = PENDING_COLAB_FLOWS.lock() {
                    prune_expired_colab_flows(&mut map);
                    let same_email: Vec<String> = map
                        .iter()
                        .filter(|(_, f)| f.email == key)
                        .map(|(k, _)| k.clone())
                        .collect();
                    for fid in same_email {
                        if let Some(mut f) = map.remove(&fid) {
                            let _ = f.child.kill();
                            let _ = f.child.wait();
                        }
                    }
                }
                let _ = run_cmd_timeout(
                    "python",
                    &["-c", KEYRING_DELETE_SCRIPT],
                    Duration::from_secs(10),
                );
                let colab_cmd = find_python_script_exe("colab");
                let mut cmd = Command::new(&colab_cmd);
                cmd.arg("usage")
                    .stdin(Stdio::piped())
                    .stdout(Stdio::piped())
                    .stderr(Stdio::piped());
                hide_window(&mut cmd);
                let mut child = cmd
                    .spawn()
                    .map_err(|e| format!("Colab 로그인 시작 실패: {e}"))?;
                let output = Arc::new(Mutex::new(String::new()));
                let (tx, rx) = mpsc::channel();
                if let Some(stdout) = child.stdout.take() {
                    spawn_output_collector(stdout, Arc::clone(&output), tx.clone());
                }
                if let Some(stderr) = child.stderr.take() {
                    spawn_output_collector(stderr, Arc::clone(&output), tx);
                }
                let deadline = Instant::now() + COLAB_AUTH_URL_TIMEOUT;
                let auth_url = loop {
                    if let Ok(buf) = output.lock() {
                        if let Some(m) = COLAB_AUTH_RE.find(&buf) {
                            break m.as_str().to_owned();
                        }
                    }
                    if let Ok(Some(status)) = child.try_wait() {
                        let code = status
                            .code()
                            .map_or_else(|| "unknown".to_owned(), |c| c.to_string());
                        return Err(format!("Colab 로그인 시작 실패 (code {code})"));
                    }
                    let Some(left) = deadline.checked_duration_since(Instant::now()) else {
                        let _ = child.kill();
                        let _ = child.wait();
                        return Err("Colab 로그인 URL을 가져오지 못했습니다.".to_owned());
                    };
                    let _ = rx.recv_timeout(left.min(Duration::from_millis(200)));
                };
                let flow_id = generate_flow_id();
                let mut map = PENDING_COLAB_FLOWS
                    .lock()
                    .map_err(|_| "Colab 로그인 상태를 저장할 수 없습니다.".to_owned())?;
                prune_expired_colab_flows(&mut map);
                map.insert(
                    flow_id.clone(),
                    PendingColabFlow {
                        email: key.clone(),
                        child,
                        output,
                        created_at: Instant::now(),
                    },
                );
                Ok::<V, String>(json!({
                    "ok": true,
                    "target": "colab",
                    "email": key,
                    "mode": "oauth-code",
                    "flowId": flow_id,
                    "authUrl": auth_url,
                }))
            })
            .await
            .unwrap_or_else(|_| Err("Colab 연결 작업이 중단되었습니다.".to_owned()));
            match result {
                Ok(v) => (StatusCode::OK, Json(v)),
                Err(msg) => bad(msg),
            }
        }
        _ => bad("지원하지 않는 연결 대상입니다."),
    }
}

async fn post_colab_code(headers: HeaderMap, Json(body): Json<V>) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let flow_id = text(&body["flowId"]).trim().to_owned();
    let code = text(&body["code"]).trim().to_owned();
    if flow_id.is_empty() {
        return bad("진행 중인 Colab 로그인 세션이 없거나 만료되었습니다. 다시 시도해 주세요.");
    }
    let flow = {
        let Ok(mut map) = PENDING_COLAB_FLOWS.lock() else {
            return bad("진행 중인 Colab 로그인 세션을 확인할 수 없습니다.");
        };
        prune_expired_colab_flows(&mut map);
        if !map.contains_key(&flow_id) {
            return bad("진행 중인 Colab 로그인 세션이 없거나 만료되었습니다. 다시 시도해 주세요.");
        }
        if code.is_empty() {
            return bad("인증 코드를 입력해 주세요.");
        }
        match map.remove(&flow_id) {
            Some(f) => f,
            None => {
                return bad("진행 중인 Colab 로그인 세션이 없거나 만료되었습니다. 다시 시도해 주세요.");
            }
        }
    };
    let result = tokio::task::spawn_blocking(move || {
        let mut child = flow.child;
        let write_ok = if let Some(mut stdin) = child.stdin.take() {
            stdin.write_all(format!("{code}\n").as_bytes()).is_ok()
        } else {
            false
        };
        if !write_ok {
            let _ = child.kill();
            let _ = child.wait();
            return Err("Colab 인증 코드 전달에 실패했습니다.".to_owned());
        }
        let deadline = Instant::now() + COLAB_CODE_TIMEOUT;
        let exit_ok = loop {
            match child.try_wait() {
                Ok(Some(status)) => break status.success(),
                Ok(None) => {
                    if Instant::now() >= deadline {
                        let _ = child.kill();
                        let _ = child.wait();
                        break false;
                    }
                    thread::sleep(Duration::from_millis(100));
                }
                Err(_) => {
                    let _ = child.kill();
                    let _ = child.wait();
                    break false;
                }
            }
        };
        if !exit_ok {
            let out = flow
                .output
                .lock()
                .map(|s| s.clone())
                .unwrap_or_default();
            let detail = tail_detail(&out, "");
            return Err(if detail.is_empty() {
                "Colab 인증 코드 확인 실패".to_owned()
            } else {
                format!("Colab 인증 코드 확인 실패: {detail}")
            });
        }
        let tok_out = run_cmd_timeout(
            "python",
            &["-c", KEYRING_READ_SCRIPT],
            Duration::from_secs(10),
        );
        let tok_str = tok_out.stdout.trim();
        if !tok_out.ok || tok_str.is_empty() {
            return Err("Colab 인증 토큰을 저장하지 못했습니다.".to_owned());
        }
        let parsed: V = serde_json::from_str(tok_str)
            .map_err(|_| "유효한 Colab 토큰 형식이 아닙니다.".to_owned())?;
        if !parsed["refresh_token"]
            .as_str()
            .is_some_and(|s| !s.trim().is_empty())
        {
            return Err("유효한 Colab refresh_token을 찾지 못했습니다.".to_owned());
        }
        let cwd = env::current_dir().map_err(|_| "저장 경로를 확인할 수 없습니다.".to_owned())?;
        let dest = cwd
            .join("data")
            .join("google-profiles")
            .join(sanitize_email_key(&flow.email))
            .join("colab-token.json");
        write_json_atomic(&dest, &parsed)?;
        Ok::<V, String>(json!({ "ok": true, "email": flow.email }))
    })
    .await
    .unwrap_or_else(|_| Err("Colab 인증 처리 작업이 중단되었습니다.".to_owned()));
    match result {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err(msg) => bad(msg),
    }
}

pub(crate) fn router() -> Router<Hub> {
    Router::new()
        .route("/api/agy/benefits/adc", post(post_adc))
        .route("/api/agy/benefits/install", post(post_install))
        .route("/api/agy/benefits/connect", post(post_connect))
        .route("/api/agy/benefits/colab-code", post(post_colab_code))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_ccu_info_payload_strips_prefix_and_handles_missing_balance() {
        let with_prefix = ")]}'\n{\"currentBalance\":123.456,\"consumptionRateHourly\":1.234}";
        let parsed = parse_ccu_info_payload(with_prefix).expect("should parse prefixed payload");
        assert_eq!(parsed["balance"], 123.46);
        assert_eq!(parsed["burnRate"], 1.23);

        let fallback = "{\"balance\":42.5}";
        let parsed_fb = parse_ccu_info_payload(fallback).expect("should parse fallback balance");
        assert_eq!(parsed_fb["balance"], 42.5);
        assert!(parsed_fb["burnRate"].is_null());

        let missing = "{\"consumptionRateHourly\":2.0}";
        assert!(parse_ccu_info_payload(missing).is_none());
        assert!(parse_ccu_info_payload("not json").is_none());
    }

    #[test]
    fn is_valid_bq_table_allows_safe_refs_and_rejects_injection() {
        assert!(is_valid_bq_table("my-proj.billing_ds.gcp_export"));
        assert!(is_valid_bq_table("  proj.ds.tbl  "));
        assert!(!is_valid_bq_table(""));
        assert!(!is_valid_bq_table("single_segment"));
        assert!(!is_valid_bq_table("proj.ds.tbl; DROP TABLE x"));
        assert!(!is_valid_bq_table("proj.ds.tbl` UNION SELECT 1--"));
        assert!(!is_valid_bq_table("proj.ds/tbl"));
    }

    #[test]
    fn find_python_script_exe_discovers_temp_scripts_dir() {
        let tmp = tempfile::tempdir().unwrap();
        let (app_data, local_app_data, home, expected) = if cfg!(windows) {
            let scripts = tmp
                .path()
                .join("Python")
                .join("Python312")
                .join("Scripts");
            fs::create_dir_all(&scripts).unwrap();
            let exe = scripts.join("colab.cmd");
            fs::write(&exe, b"@echo off\r\n").unwrap();
            (Some(tmp.path().to_path_buf()), None, None, exe)
        } else {
            let bin = tmp.path().join(".local").join("bin");
            fs::create_dir_all(&bin).unwrap();
            let exe = bin.join("colab");
            fs::write(&exe, b"#!/bin/sh\n").unwrap();
            (None, None, Some(tmp.path().to_path_buf()), exe)
        };
        let found = find_python_script_exe_with_env("colab", app_data, local_app_data, home, None);
        assert_eq!(PathBuf::from(found), expected);

        let miss = find_python_script_exe_with_env(
            "definitely-nonexistent-tool-xyz",
            None,
            None,
            None,
            None,
        );
        assert_eq!(miss, "definitely-nonexistent-tool-xyz");
    }

    #[test]
    fn save_adc_json_validates_and_writes_atomically() {
        let tmp = tempfile::tempdir().unwrap();
        let data_dir = tmp.path().join("data");

        assert!(save_adc_json(
            &data_dir,
            "not-an-email",
            &json!({"client_id":"cid","refresh_token":"rt"})
        )
        .is_err());

        assert!(save_adc_json(
            &data_dir,
            "../bad@example.test",
            &json!({"client_id":"cid","refresh_token":"rt"})
        )
        .is_err());

        assert!(save_adc_json(
            &data_dir,
            "user@example.test",
            &json!({"client_id":"cid"})
        )
        .is_err());

        assert!(save_adc_json(
            &data_dir,
            "user@example.test",
            &json!("{invalid-json")
        )
        .is_err());

        let saved_key = save_adc_json(
            &data_dir,
            "User@Example.Test",
            &json!(r#"{"client_id":"cid-1","client_secret":"cs-1","refresh_token":"rt-1"}"#),
        )
        .expect("valid adc json should succeed");
        assert_eq!(saved_key, "user@example.test");

        let adc_path = data_dir
            .join("google-profiles")
            .join(&saved_key)
            .join("adc.json");
        let parsed: V = serde_json::from_slice(&fs::read(&adc_path).unwrap()).unwrap();
        assert_eq!(parsed["client_id"], "cid-1");
        assert_eq!(parsed["refresh_token"], "rt-1");
    }
}
