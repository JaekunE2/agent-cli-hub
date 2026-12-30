use super::*;
use axum::{
    body::{Body, to_bytes},
    extract::{OriginalUri, Path, State},
    http::{HeaderValue, Method, header},
    response::{IntoResponse, Response},
    routing::any,
};
use reqwest::{Client, Url, redirect::Policy};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::Write,
    path::{Path as FsPath, PathBuf},
    sync::{
        OnceLock,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};
use subtle::ConstantTimeEq;

const ALLOWED_POSTS: &[&str] = &[
    "sessions",
    "run",
    "stop",
    "resume",
    "queueadd",
    "steer",
    "interruptsend",
];
const MAX_PROXY_BODY: usize = 16 * 1024 * 1024;

static CFG: OnceLock<Option<DeltaConfig>> = OnceLock::new();
static UI_UP: AtomicBool = AtomicBool::new(false);
static STATUS_CLIENT: OnceLock<Option<Client>> = OnceLock::new();
static PROXY_CLIENT: OnceLock<Option<Client>> = OnceLock::new();

#[derive(Clone, Debug, PartialEq, Eq)]
struct DeltaConfig {
    portal: String,
    hub: String,
    file: PathBuf,
    ui_port: u16,
    default_project: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct DeltaSession {
    user: String,
    cookie: String,
    at: String,
}

impl DeltaConfig {
    fn from_cfg(cfg: &V) -> Option<Self> {
        let dc = cfg.get("delta")?;
        if !dc.is_object() {
            return None;
        }
        let portal = dc["portal"].as_str()?.trim_end_matches('/').to_owned();
        let hub = dc["hub"].as_str()?.trim_end_matches('/').to_owned();
        if portal.is_empty() || hub.is_empty() {
            return None;
        }
        let secrets = cfg["secretsDir"]
            .as_str()
            .filter(|s| !s.is_empty())
            .or_else(|| {
                cfg["calendar"]["secretsDir"]
                    .as_str()
                    .filter(|s| !s.is_empty())
            })
            .unwrap_or("data/secrets");
        let file = dc["sessionFile"]
            .as_str()
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(secrets).join("delta-session.json"));
        let ui_port = dc["uiPort"]
            .as_u64()
            .and_then(|n| u16::try_from(n).ok())
            .filter(|&n| n > 0)
            .unwrap_or(7790);
        let default_project = dc["defaultProject"].as_str().unwrap_or("").to_owned();
        Some(Self {
            portal,
            hub,
            file,
            ui_port,
            default_project,
        })
    }
}

pub(super) fn init(cfg: &V) {
    let _ = CFG.set(DeltaConfig::from_cfg(cfg));
}

pub(super) fn enabled() -> bool {
    CFG.get().is_some_and(Option::is_some)
}

fn delta_cfg() -> Option<&'static DeltaConfig> {
    CFG.get().and_then(Option::as_ref)
}

fn status_client() -> Option<&'static Client> {
    STATUS_CLIENT
        .get_or_init(|| {
            Client::builder()
                .no_proxy()
                .redirect(Policy::none())
                .timeout(Duration::from_secs(5))
                .build()
                .ok()
        })
        .as_ref()
}

fn proxy_client() -> Option<&'static Client> {
    PROXY_CLIENT
        .get_or_init(|| {
            Client::builder()
                .no_proxy()
                .redirect(Policy::none())
                .timeout(Duration::from_secs(30))
                .build()
                .ok()
        })
        .as_ref()
}

fn json_resp(code: Code, body: V) -> Response {
    let mut r = (code, Json(body)).into_response();
    r.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

fn require_local(headers: &HeaderMap) -> std::result::Result<(), Response> {
    if crate::sessions::local(headers) {
        Ok(())
    } else {
        Err(json_resp(Code::FORBIDDEN, json!({ "error": DENIED.1 })))
    }
}

fn require_cfg() -> std::result::Result<&'static DeltaConfig, Response> {
    delta_cfg().ok_or_else(|| {
        json_resp(
            Code::NOT_FOUND,
            json!({ "error": "Delta Hub가 설정되지 않았습니다 (config.json \"delta\": {\"portal\", \"hub\"})" }),
        )
    })
}

fn read_session_sync(path: &FsPath) -> Option<DeltaSession> {
    let bytes = fs::read(path).ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn write_session_sync(path: &FsPath, session: &DeltaSession) -> std::io::Result<()> {
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| FsPath::new("."));
    fs::create_dir_all(parent)?;
    let data = serde_json::to_vec_pretty(session).map_err(std::io::Error::other)?;
    let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = tmp
            .as_file()
            .set_permissions(fs::Permissions::from_mode(0o600));
    }
    tmp.write_all(&data)?;
    tmp.as_file().sync_all()?;
    tmp.persist(path).map_err(|e| e.error)?;
    Ok(())
}

async fn read_session(cfg: &DeltaConfig) -> Option<DeltaSession> {
    let path = cfg.file.clone();
    spawn_blocking(move || read_session_sync(&path))
        .await
        .ok()
        .flatten()
}

async fn write_session(cfg: &DeltaConfig, session: DeltaSession) -> std::io::Result<()> {
    let path = cfg.file.clone();
    spawn_blocking(move || write_session_sync(&path, &session))
        .await
        .map_err(std::io::Error::other)?
}

fn valid_subpath(sub: &str) -> bool {
    sub.as_bytes()
        .first()
        .is_some_and(u8::is_ascii_lowercase)
        && sub
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'/')
}

fn strip_token(query: Option<&str>) -> String {
    strip_query_param(query, "t")
}

fn strip_query_param(query: Option<&str>, key: &str) -> String {
    let Some(q) = query.filter(|s| !s.is_empty()) else {
        return String::new();
    };
    let prefix = format!("{key}=");
    let kept: Vec<&str> = q
        .split('&')
        .filter(|part| !part.is_empty() && !part.starts_with(&prefix) && *part != key)
        .collect();
    if kept.is_empty() {
        String::new()
    } else {
        format!("?{}", kept.join("&"))
    }
}

fn random_uuid() -> String {
    let mut b = [0u8; 16];
    let _ = getrandom::fill(&mut b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    format!(
        "{:02x}{:02x}{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], b[10], b[11], b[12], b[13],
        b[14], b[15]
    )
}

fn ui_port_value(cfg: &DeltaConfig) -> V {
    if UI_UP.load(Ordering::Acquire) {
        json!(cfg.ui_port)
    } else {
        V::Null
    }
}

async fn compute_status(cfg: &DeltaConfig) -> V {
    let base_ui = ui_port_value(cfg);
    let Some(sess) = read_session(cfg).await else {
        return json!({
            "configured": true,
            "hub": cfg.hub,
            "uiPort": base_ui,
            "defaultProject": cfg.default_project,
            "loggedIn": false
        });
    };
    let status_code = match status_client() {
        Some(client) => client
            .get(format!("{}/", cfg.hub))
            .header("cookie", &sess.cookie)
            .send()
            .await
            .ok()
            .map(|r| r.status().as_u16()),
        None => None,
    };
    let logged_in = status_code.is_some_and(|s| s < 300);
    json!({
        "configured": true,
        "loggedIn": logged_in,
        "status": status_code,
        "user": sess.user,
        "at": sess.at,
        "hub": cfg.hub,
        "uiPort": base_ui,
        "defaultProject": cfg.default_project
    })
}

async fn login(headers: HeaderMap, Json(body): Json<V>) -> Response {
    if let Err(r) = require_local(&headers) {
        return r;
    }
    let cfg = match require_cfg() {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Some(client) = proxy_client() else {
        return json_resp(
            Code::INTERNAL_SERVER_ERROR,
            json!({ "error": "http client unavailable" }),
        );
    };
    let user = text(&body["user"]).to_owned();
    let password = text(&body["password"]).to_owned();
    let code: String = text(&body["code"])
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();

    let Ok(mut form_url) = Url::parse("http://localhost") else {
        return json_resp(Code::INTERNAL_SERVER_ERROR, json!({ "error": "url error" }));
    };
    form_url
        .query_pairs_mut()
        .append_pair("user", &user)
        .append_pair("password", &password)
        .append_pair("code", &code)
        .append_pair("next", "/");
    let form_body = form_url.query().unwrap_or("").to_owned();

    let resp = match client
        .post(format!("{}/login", cfg.portal))
        .header("content-type", "application/x-www-form-urlencoded")
        .header("origin", &cfg.portal)
        .body(form_body)
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            return json_resp(
                Code::BAD_GATEWAY,
                json!({ "error": format!("Delta 포털에 연결할 수 없습니다: {e}") }),
            );
        }
    };

    let cookies: Vec<String> = resp
        .headers()
        .get_all(header::SET_COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .filter_map(|s| s.split(';').next())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned)
        .collect();

    let code_num = resp.status().as_u16();
    if code_num >= 400 || cookies.is_empty() {
        return json_resp(
            Code::UNAUTHORIZED,
            json!({ "error": format!("로그인 실패 ({code_num}) — 아이디·비밀번호·인증 코드를 확인하세요") }),
        );
    }

    let session = DeltaSession {
        user,
        cookie: cookies.join("; "),
        at: now(),
    };
    if let Err(e) = write_session(cfg, session).await {
        return json_resp(
            Code::SERVICE_UNAVAILABLE,
            json!({ "error": format!("세션 저장 실패: {e}") }),
        );
    }

    let mut st = compute_status(cfg).await;
    if let Some(obj) = st.as_object_mut() {
        obj.insert("ok".to_owned(), json!(true));
    }
    json_resp(Code::OK, st)
}

async fn status(headers: HeaderMap) -> Response {
    if let Err(r) = require_local(&headers) {
        return r;
    }
    let Some(cfg) = delta_cfg() else {
        return json_resp(Code::OK, json!({ "configured": false, "loggedIn": false }));
    };
    json_resp(Code::OK, compute_status(cfg).await)
}

async fn proxy_hub(
    headers: HeaderMap,
    method: Method,
    Path(sub): Path<String>,
    OriginalUri(uri): OriginalUri,
    body: Body,
) -> Response {
    if let Err(r) = require_local(&headers) {
        return r;
    }
    let cfg = match require_cfg() {
        Ok(c) => c,
        Err(r) => return r,
    };
    if !valid_subpath(&sub) {
        return json_resp(Code::BAD_REQUEST, json!({ "error": "bad path" }));
    }
    if method != Method::GET
        && !(method == Method::POST && ALLOWED_POSTS.contains(&sub.as_str()))
    {
        return json_resp(
            Code::FORBIDDEN,
            json!({ "error": format!("허용되지 않은 Delta 작업: {method} {sub}") }),
        );
    }
    let Some(sess) = read_session(cfg).await else {
        let relogin = Code::from_u16(419).unwrap_or(Code::UNAUTHORIZED);
        return json_resp(
            relogin,
            json!({ "error": "Delta Hub에 로그인되어 있지 않습니다 (🛰 Delta Hub 화면에서 로그인)", "relogin": true }),
        );
    };
    let Some(client) = proxy_client() else {
        return json_resp(
            Code::INTERNAL_SERVER_ERROR,
            json!({ "error": "http client unavailable" }),
        );
    };
    let req_method = match reqwest::Method::from_bytes(method.as_str().as_bytes()) {
        Ok(m) => m,
        Err(_) => return json_resp(Code::BAD_REQUEST, json!({ "error": "invalid method" })),
    };

    let query = strip_token(uri.query());
    let target = format!("{}/hub-api/{sub}{query}", cfg.hub);
    let mut req = client
        .request(req_method, &target)
        .header("cookie", &sess.cookie)
        .header("accept", "application/json");

    if method == Method::POST {
        let bytes = match to_bytes(body, MAX_PROXY_BODY).await {
            Ok(b) => b,
            Err(_) => {
                return json_resp(
                    Code::PAYLOAD_TOO_LARGE,
                    json!({ "error": "request body too large" }),
                );
            }
        };
        let payload = if bytes.is_empty() {
            b"{}".to_vec()
        } else {
            bytes.to_vec()
        };
        req = req
            .header("content-type", "application/json")
            .header("x-hub-request", "local-ui")
            .header("idempotency-key", random_uuid())
            .header("origin", &cfg.hub)
            .header("referer", format!("{}/", cfg.hub))
            .body(payload);
    }

    let resp = match req.send().await {
        Ok(r) => r,
        Err(e) => {
            return json_resp(
                Code::BAD_GATEWAY,
                json!({ "error": format!("Delta Hub 연결 실패: {e}") }),
            );
        }
    };

    if resp.status().is_redirection() {
        let relogin = Code::from_u16(419).unwrap_or(Code::UNAUTHORIZED);
        return json_resp(
            relogin,
            json!({ "error": "Delta Hub 세션이 만료됐습니다 — 다시 로그인하세요", "relogin": true }),
        );
    }

    let upstream_status =
        Code::from_u16(resp.status().as_u16()).unwrap_or(Code::BAD_GATEWAY);
    let content_type = resp
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/json")
        .to_owned();
    let body_bytes = match resp.bytes().await {
        Ok(b) => b,
        Err(e) => {
            return json_resp(
                Code::BAD_GATEWAY,
                json!({ "error": format!("Delta Hub 응답 읽기 실패: {e}") }),
            );
        }
    };

    let out = Response::builder()
        .status(upstream_status)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::CACHE_CONTROL, "no-store");
    if let Ok(built) = out.body(Body::from(body_bytes)) {
        built
    } else {
        json_resp(
            Code::INTERNAL_SERVER_ERROR,
            json!({ "error": "failed to build response" }),
        )
    }
}

async fn handoff(headers: HeaderMap) -> Response {
    if let Err(r) = require_local(&headers) {
        return r;
    }
    let cfg = match require_cfg() {
        Ok(c) => c,
        Err(r) => return r,
    };
    match read_session(cfg).await {
        Some(ds) => json_resp(
            Code::OK,
            json!({ "url": format!("{}/", cfg.hub), "cookie": ds.cookie }),
        ),
        None => json_resp(
            Code::NOT_FOUND,
            json!({ "error": "Delta Hub에 먼저 로그인하세요" }),
        ),
    }
}

async fn logout(headers: HeaderMap) -> Response {
    if let Err(r) = require_local(&headers) {
        return r;
    }
    let cfg = match require_cfg() {
        Ok(c) => c,
        Err(r) => return r,
    };
    let path = cfg.file.clone();
    let _ = spawn_blocking(move || {
        let _ = fs::remove_file(path);
    })
    .await;
    json_resp(Code::OK, json!({ "ok": true }))
}

pub(super) fn routes() -> Router<Hub> {
    Router::new()
        .route("/api/delta/login", post(login))
        .route("/api/delta/status", get(status))
        .route("/api/delta/hub/{*sub}", any(proxy_hub))
        .route("/api/delta/handoff", get(handoff))
        .route("/api/delta/logout", post(logout))
}

#[derive(Clone)]
struct UiState {
    cfg: &'static DeltaConfig,
    token: String,
    hub_port: u16,
}

fn cookie_has_token(cookie_header: &str, token: &str) -> bool {
    let expected = format!("ccd_dk={token}");
    cookie_header
        .split(';')
        .map(str::trim)
        .any(|part| bool::from(part.as_bytes().ct_eq(expected.as_bytes())))
}

fn query_param(query: Option<&str>, key: &str) -> Option<String> {
    let url = Url::parse(&format!("http://localhost/?{}", query?)).ok()?;
    url.query_pairs()
        .find(|(k, _)| k == key)
        .map(|(_, v)| v.into_owned())
}

fn is_public_ui_asset(path: &str) -> bool {
    path == "/manifest.webmanifest"
        || path == "/favicon.ico"
        || path.starts_with("/_next/static/")
}

fn strip_cookie_attr(raw: &str) -> String {
    raw.split(';')
        .filter(|part| {
            let trimmed = part.trim().to_ascii_lowercase();
            trimmed != "secure" && !trimmed.starts_with("domain=")
        })
        .collect::<Vec<_>>()
        .join("; ")
}

async fn ui_proxy(
    State(st): State<UiState>,
    method: Method,
    headers: HeaderMap,
    OriginalUri(uri): OriginalUri,
    body: Body,
) -> Response {
    if let Some(k) = query_param(uri.query(), "k") {
        if bool::from(k.as_bytes().ct_eq(st.token.as_bytes())) {
            let rest = strip_query_param(uri.query(), "k");
            let loc = format!("{}{}", uri.path(), rest);
            let cookie = format!(
                "ccd_dk={}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000",
                st.token
            );
            if let (Ok(loc_val), Ok(ck_val)) =
                (HeaderValue::from_str(&loc), HeaderValue::from_str(&cookie))
            {
                return (
                    Code::FOUND,
                    [(header::SET_COOKIE, ck_val), (header::LOCATION, loc_val)],
                )
                    .into_response();
            }
        }
    }

    let cookie_hdr = headers
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if !cookie_has_token(cookie_hdr, &st.token) && !is_public_ui_asset(uri.path()) {
        return (
            Code::UNAUTHORIZED,
            [(header::CONTENT_TYPE, "text/html; charset=utf-8")],
            "<p>허브의 🛰 Delta Hub에서 \"로그인된 허브 열기\"로 들어오세요.</p>",
        )
            .into_response();
    }

    let Some(sess) = read_session(st.cfg).await else {
        let loc = format!("http://127.0.0.1:{}/?open=delta", st.hub_port);
        if let Ok(v) = HeaderValue::from_str(&loc) {
            return (Code::FOUND, [(header::LOCATION, v)]).into_response();
        }
        return Code::FOUND.into_response();
    };

    let Some(client) = proxy_client() else {
        return (Code::INTERNAL_SERVER_ERROR, "http client unavailable").into_response();
    };
    let req_method = match reqwest::Method::from_bytes(method.as_str().as_bytes()) {
        Ok(m) => m,
        Err(_) => return (Code::BAD_REQUEST, "invalid method").into_response(),
    };
    let body_bytes = match to_bytes(body, MAX_PROXY_BODY).await {
        Ok(b) => b,
        Err(_) => return (Code::PAYLOAD_TOO_LARGE, "request body too large").into_response(),
    };

    let pq = uri
        .path_and_query()
        .map(|x| x.as_str())
        .unwrap_or("/");
    let upstream_url = format!("{}{pq}", st.cfg.hub);
    let hub_parsed = Url::parse(&st.cfg.hub).ok();
    let hub_origin = hub_parsed
        .as_ref()
        .map(|u| u.origin().ascii_serialization())
        .unwrap_or_else(|| st.cfg.hub.clone());

    let mut req = client.request(req_method, &upstream_url);
    for (name, value) in &headers {
        let lower = name.as_str();
        if matches!(
            lower,
            "host"
                | "connection"
                | "accept-encoding"
                | "cookie"
                | "content-length"
                | "transfer-encoding"
        ) {
            continue;
        }
        if lower == "origin" {
            req = req.header("origin", &hub_origin);
            continue;
        }
        if lower == "referer" {
            if let Some(ref_path) = value
                .to_str()
                .ok()
                .and_then(|r| Url::parse(r).ok())
                .map(|u| u.path().to_owned())
            {
                req = req.header("referer", format!("{hub_origin}{ref_path}"));
            }
            continue;
        }
        if let Ok(val) = value.to_str() {
            req = req.header(lower, val);
        }
    }

    let mut cookies = vec![sess.cookie.clone()];
    for part in cookie_hdr.split(';').map(str::trim) {
        if !part.is_empty() && !part.starts_with("ccd_dk=") && !part.starts_with("hl_s=") {
            cookies.push(part.to_owned());
        }
    }
    req = req.header("cookie", cookies.join("; "));
    if !body_bytes.is_empty() {
        req = req.body(body_bytes.to_vec());
    }

    let resp = match req.send().await {
        Ok(r) => r,
        Err(e) => {
            return (
                Code::BAD_GATEWAY,
                [(header::CONTENT_TYPE, "text/plain; charset=utf-8")],
                format!("Delta Hub에 연결할 수 없습니다: {e}"),
            )
                .into_response();
        }
    };

    let status_code = Code::from_u16(resp.status().as_u16()).unwrap_or(Code::BAD_GATEWAY);
    let resp_headers = resp.headers().clone();
    let resp_bytes = match resp.bytes().await {
        Ok(b) => b,
        Err(e) => {
            return (
                Code::BAD_GATEWAY,
                [(header::CONTENT_TYPE, "text/plain; charset=utf-8")],
                format!("Delta Hub 응답 읽기 실패: {e}"),
            )
                .into_response();
        }
    };

    let mut fresh_cookie: Option<String> = None;
    let mut keep_cookies: Vec<String> = Vec::new();
    for val in resp_headers.get_all(header::SET_COOKIE) {
        if let Ok(s) = val.to_str() {
            if let Some(first) = s.split(';').next().map(str::trim) {
                if first.starts_with("hl_s=") && first.len() > 5 {
                    fresh_cookie = Some(first.to_owned());
                    continue;
                }
            }
            keep_cookies.push(strip_cookie_attr(s));
        }
    }
    if let Some(new_ck) = fresh_cookie {
        let updated = DeltaSession {
            user: sess.user,
            cookie: new_ck,
            at: now(),
        };
        let _ = write_session(st.cfg, updated).await;
    }

    let mut builder = Response::builder().status(status_code);
    for (name, value) in &resp_headers {
        let lower = name.as_str();
        if matches!(
            lower,
            "connection" | "transfer-encoding" | "content-length" | "set-cookie"
        ) {
            continue;
        }
        if lower == "location" {
            if let Ok(loc) = value.to_str() {
                let mut rewritten = loc.replacen(&hub_origin, "", 1);
                if status_code.is_redirection() && rewritten.contains("/login") {
                    rewritten = format!("http://127.0.0.1:{}/?open=delta", st.hub_port);
                }
                builder = builder.header(header::LOCATION, rewritten);
                continue;
            }
        }
        builder = builder.header(name, value);
    }
    for ck in keep_cookies {
        builder = builder.header(header::SET_COOKIE, ck);
    }

    builder
        .body(Body::from(resp_bytes))
        .unwrap_or_else(|_| Code::INTERNAL_SERVER_ERROR.into_response())
}

pub(super) fn start(h: &Hub) {
    let Some(cfg) = delta_cfg() else { return };
    if h.port != 7777 {
        return;
    }
    let state = UiState {
        cfg,
        token: h.auth.token.clone(),
        hub_port: h.port,
    };
    let mut stop = h.stop.subscribe();
    tokio::spawn(async move {
        let listener = match tokio::net::TcpListener::bind(("127.0.0.1", cfg.ui_port)).await {
            Ok(l) => l,
            Err(e) => {
                eprintln!("[delta-ui] {e}");
                return;
            }
        };
        UI_UP.store(true, Ordering::Release);
        let app = Router::new().fallback(ui_proxy).with_state(state);
        let _ = axum::serve(listener, app)
            .with_graceful_shutdown(async move {
                let _ = stop.changed().await;
            })
            .await;
        UI_UP.store(false, Ordering::Release);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strip_token_removes_only_t_param() {
        assert_eq!(strip_token(None), "");
        assert_eq!(strip_token(Some("")), "");
        assert_eq!(strip_token(Some("t=abc")), "");
        assert_eq!(strip_token(Some("t=abc&foo=1")), "?foo=1");
        assert_eq!(strip_token(Some("foo=1&t=abc")), "?foo=1");
        assert_eq!(strip_token(Some("foo=1&t=abc&bar=2")), "?foo=1&bar=2");
        assert_eq!(strip_token(Some("type=1&t=abc")), "?type=1");
        assert_eq!(strip_token(Some("foo=1")), "?foo=1");
    }

    #[test]
    fn valid_subpath_checks_pattern() {
        assert!(valid_subpath("snapshot"));
        assert!(valid_subpath("sessions"));
        assert!(valid_subpath("sessions/123/run"));
        assert!(valid_subpath("a0/b1"));
        assert!(!valid_subpath(""));
        assert!(!valid_subpath("/snapshot"));
        assert!(!valid_subpath("123"));
        assert!(!valid_subpath("Run"));
        assert!(!valid_subpath("../etc"));
        assert!(!valid_subpath("run?x=1"));
        assert!(!valid_subpath("run_now"));
    }

    #[test]
    fn delta_config_from_cfg_parses_and_defaults() {
        assert_eq!(DeltaConfig::from_cfg(&json!({})), None);
        assert_eq!(
            DeltaConfig::from_cfg(&json!({ "delta": { "portal": "https://p/" } })),
            None
        );
        assert_eq!(
            DeltaConfig::from_cfg(&json!({ "delta": { "portal": "", "hub": "https://h" } })),
            None
        );

        let cfg = DeltaConfig::from_cfg(&json!({
            "delta": {
                "portal": "https://portal.example.com///",
                "hub": "https://hub.example.com/"
            }
        }))
        .expect("valid delta config");
        assert_eq!(cfg.portal, "https://portal.example.com");
        assert_eq!(cfg.hub, "https://hub.example.com");
        assert_eq!(cfg.file, PathBuf::from("data/secrets/delta-session.json"));
        assert_eq!(cfg.ui_port, 7790);
        assert_eq!(cfg.default_project, "");

        let custom = DeltaConfig::from_cfg(&json!({
            "secretsDir": "custom/secrets",
            "delta": {
                "portal": "http://127.0.0.1:9001",
                "hub": "http://127.0.0.1:9002",
                "uiPort": 8890,
                "defaultProject": "proj-a"
            }
        }))
        .expect("custom delta config");
        assert_eq!(
            custom.file,
            PathBuf::from("custom/secrets/delta-session.json")
        );
        assert_eq!(custom.ui_port, 8890);
        assert_eq!(custom.default_project, "proj-a");

        let with_file = DeltaConfig::from_cfg(&json!({
            "delta": {
                "portal": "http://127.0.0.1:9001",
                "hub": "http://127.0.0.1:9002",
                "sessionFile": "tmp/delta.json",
                "uiPort": 0
            }
        }))
        .expect("sessionFile delta config");
        assert_eq!(with_file.file, PathBuf::from("tmp/delta.json"));
        assert_eq!(with_file.ui_port, 7790);
    }
}
