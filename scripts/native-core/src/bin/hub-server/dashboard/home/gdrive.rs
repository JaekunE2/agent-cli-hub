use super::{Hub, Json, State, StatusCode, V, json, policy, sessions};
use axum::{
    Router,
    body::Bytes,
    extract::Query,
    http::HeaderMap,
    response::{Html, IntoResponse, Response},
    routing::{get, post},
};
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use regex::Regex;
use reqwest::{
    Client, Url,
    header::{AUTHORIZATION, CONTENT_LENGTH, CONTENT_TYPE, LOCATION},
    redirect::Policy,
};
use serde_json::Map;
use std::{
    collections::HashMap,
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use subtle::ConstantTimeEq;

const DRIVE_SCOPE: &str = "https://www.googleapis.com/auth/drive.file";
const OAUTH_AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const DEFAULT_OAUTH_BASE: &str = "https://oauth2.googleapis.com";
const DEFAULT_DRIVE_API_BASE: &str = "https://www.googleapis.com/drive/v3";
const DEFAULT_UPLOAD_API_BASE: &str = "https://www.googleapis.com/upload/drive/v3";
const ROOT_FOLDER_NAME: &str = "Agent CLI Hub";
const MULTIPART_LIMIT: usize = 5 * 1024 * 1024;
const ERR_LOCAL: &str = "허브 PC에서만 변경할 수 있습니다.";

const PATH_SEGMENT_SET: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'~');

static SENSITIVE_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)(?:^|[\\/])(?:\.token|\.env(?:\.[^\\/]+)?|secrets|id_rsa[^\\/]*|[^\\/]+\.(?:key|pem|pfx|p12))$",
    )
    .expect("valid sensitive path regex")
});

static SERVICE: LazyLock<DriveService> = LazyLock::new(DriveService::default_paths);

type Reply = (StatusCode, Json<V>);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum ErrorKind {
    NotConnected,
    NotConfigured,
    InvalidInput,
    Failed,
}

#[derive(Debug)]
struct DriveError {
    kind: ErrorKind,
    message: String,
    http_status: Option<u16>,
}

impl DriveError {
    fn not_connected() -> Self {
        Self {
            kind: ErrorKind::NotConnected,
            message: "Google Drive가 연결되지 않았습니다.".to_owned(),
            http_status: None,
        }
    }

    fn not_configured(client_path: &Path) -> Self {
        Self {
            kind: ErrorKind::NotConfigured,
            message: format!("OAuth 클라이언트 파일이 없습니다: {}", client_path.display()),
            http_status: None,
        }
    }

    fn invalid(message: impl Into<String>) -> Self {
        Self {
            kind: ErrorKind::InvalidInput,
            message: message.into(),
            http_status: None,
        }
    }

    fn failed(message: impl Into<String>) -> Self {
        Self {
            kind: ErrorKind::Failed,
            message: message.into(),
            http_status: None,
        }
    }

    fn with_status(status: u16, message: impl Into<String>) -> Self {
        Self {
            kind: ErrorKind::Failed,
            message: message.into(),
            http_status: Some(status),
        }
    }

    fn code(&self) -> &'static str {
        match self.kind {
            ErrorKind::NotConnected => "NOT_CONNECTED",
            ErrorKind::NotConfigured => "NOT_CONFIGURED",
            ErrorKind::InvalidInput | ErrorKind::Failed => "UPLOAD_FAILED",
        }
    }

    fn reply_status(&self) -> StatusCode {
        match self.kind {
            ErrorKind::NotConnected => StatusCode::UNAUTHORIZED,
            ErrorKind::NotConfigured | ErrorKind::InvalidInput => StatusCode::BAD_REQUEST,
            ErrorKind::Failed => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }
}

#[derive(Clone, Debug)]
struct OAuthClient {
    client_id: String,
    client_secret: String,
}

struct DriveState {
    token: Option<Map<String, V>>,
    oauth_nonce: Option<String>,
}

struct DriveService {
    base_dir: PathBuf,
    client_path: PathBuf,
    token_path: PathBuf,
    sync_path: PathBuf,
    google_account: String,
    oauth_base: String,
    drive_api_base: String,
    upload_api_base: String,
    state: Mutex<DriveState>,
    client: Option<Client>,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn random_hex(num_bytes: usize) -> Result<String, DriveError> {
    let mut bytes = vec![0u8; num_bytes];
    getrandom::fill(&mut bytes).map_err(|_| DriveError::failed("난수 생성에 실패했습니다."))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

fn encode_segment(s: &str) -> String {
    utf8_percent_encode(s, PATH_SEGMENT_SET).to_string()
}

fn encode_form(pairs: &[(&str, &str)]) -> String {
    let mut url = Url::parse("http://localhost/").expect("static url");
    {
        let mut qp = url.query_pairs_mut();
        for (k, v) in pairs {
            qp.append_pair(k, v);
        }
    }
    url.query().unwrap_or_default().to_owned()
}

fn escape_drive_query(s: &str) -> String {
    s.replace('\\', "\\\\").replace('\'', "\\'")
}

fn html_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

fn html_page(msg: &str) -> String {
    format!(
        "<!doctype html><meta charset=\"utf-8\"><body style=\"font:16px system-ui;padding:40px;background:#17171a;color:#ecebe6\">{msg}<p><a style=\"color:#e0825f\" href=\"/\">대시보드로 돌아가기</a></p></body>"
    )
}

fn read_json(path: &Path) -> Option<V> {
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str::<V>(raw.trim_start_matches('\u{feff}')).ok()
}

fn write_json_atomic(path: &Path, value: &V, secret: bool) -> Result<(), DriveError> {
    let dir = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(dir)
        .map_err(|e| DriveError::failed(format!("디렉터리를 만들지 못했습니다: {e}")))?;
    let bytes = serde_json::to_vec_pretty(value)
        .map_err(|e| DriveError::failed(format!("JSON 직렬화에 실패했습니다: {e}")))?;
    let mut tmp = tempfile::NamedTempFile::new_in(dir)
        .map_err(|e| DriveError::failed(format!("임시 파일을 만들지 못했습니다: {e}")))?;
    tmp.write_all(&bytes)
        .and_then(|_| tmp.as_file().sync_all())
        .map_err(|e| DriveError::failed(format!("파일 쓰기에 실패했습니다: {e}")))?;
    #[cfg(unix)]
    if secret {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(tmp.path(), fs::Permissions::from_mode(0o600));
    }
    #[cfg(not(unix))]
    let _ = secret;
    tmp.persist(path)
        .map_err(|e| DriveError::failed(format!("파일 저장에 실패했습니다: {}", e.error)))?;
    Ok(())
}

fn parse_body(bytes: &Bytes) -> Map<String, V> {
    if bytes.is_empty() {
        return Map::new();
    }
    serde_json::from_slice::<V>(bytes)
        .ok()
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default()
}

fn str_field<'a>(map: &'a Map<String, V>, key: &str) -> &'a str {
    map.get(key).and_then(V::as_str).unwrap_or("")
}

fn token_str(state: Option<&Map<String, V>>, key: &str) -> Option<String> {
    state
        .and_then(|m| m.get(key))
        .and_then(V::as_str)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
}

fn clean_folder_name(raw: &str) -> String {
    let sanitized: String = raw
        .chars()
        .map(|c| {
            if matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|') {
                '_'
            } else {
                c
            }
        })
        .collect();
    sanitized.trim().chars().take(80).collect()
}

fn is_sensitive_path(path: &Path) -> bool {
    let text = path.to_string_lossy();
    SENSITIVE_RE.is_match(text.as_ref())
}

fn mime_for_ext(ext: &str) -> &'static str {
    match ext.trim_start_matches('.').to_ascii_lowercase().as_str() {
        "md" => "text/markdown; charset=utf-8",
        "txt" => "text/plain; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "csv" => "text/csv; charset=utf-8",
        "html" => "text/html; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "pdf" => "application/pdf",
        "mp4" => "video/mp4",
        "zip" => "application/zip",
        _ => "application/octet-stream",
    }
}

fn build_client() -> Option<Client> {
    Client::builder()
        .redirect(Policy::none())
        .timeout(Duration::from_secs(60))
        .build()
        .ok()
}

fn json_error_message(body: &V, fallback: String) -> String {
    body.get("error")
        .and_then(|e| e.get("message"))
        .and_then(V::as_str)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .unwrap_or(fallback)
}

fn oauth_error_message(body: &V, status: u16) -> String {
    body.get("error_description")
        .and_then(V::as_str)
        .filter(|s| !s.is_empty())
        .or_else(|| body.get("error").and_then(V::as_str).filter(|s| !s.is_empty()))
        .map(str::to_owned)
        .unwrap_or_else(|| status.to_string())
}

fn expires_at_ms(body: &V) -> i64 {
    let expires_in = body
        .get("expires_in")
        .and_then(|v| v.as_f64().or_else(|| v.as_i64().map(|n| n as f64)))
        .unwrap_or(0.0);
    now_ms().saturating_add((expires_in * 1000.0) as i64)
}

fn mtime_ms(meta: &fs::Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn resolve_abs_path(base_dir: &Path, raw: &str) -> Option<PathBuf> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let path = Path::new(trimmed);
    if path.is_absolute() {
        Some(path.to_path_buf())
    } else {
        Some(base_dir.join(path))
    }
}

impl DriveService {
    fn default_paths() -> Self {
        let base_dir = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
        let google_account = policy::load("config.json")
            .and_then(|cfg| cfg.get("googleAccount").and_then(V::as_str).map(str::to_owned))
            .unwrap_or_default();
        Self::new(
            base_dir,
            google_account,
            DEFAULT_OAUTH_BASE.to_owned(),
            DEFAULT_DRIVE_API_BASE.to_owned(),
            DEFAULT_UPLOAD_API_BASE.to_owned(),
        )
    }

    fn new(
        base_dir: PathBuf,
        google_account: String,
        oauth_base: String,
        drive_api_base: String,
        upload_api_base: String,
    ) -> Self {
        let secrets = base_dir.join("data").join("secrets");
        let client_path = secrets.join("google-oauth-client.json");
        let token_path = secrets.join("gdrive-token.json");
        let sync_path = base_dir.join("data").join("drive-sync.json");
        let token = read_json(&token_path).and_then(|v| v.as_object().cloned());
        Self {
            base_dir,
            client_path,
            token_path,
            sync_path,
            google_account,
            oauth_base: oauth_base.trim_end_matches('/').to_owned(),
            drive_api_base: drive_api_base.trim_end_matches('/').to_owned(),
            upload_api_base: upload_api_base.trim_end_matches('/').to_owned(),
            state: Mutex::new(DriveState {
                token,
                oauth_nonce: None,
            }),
            client: build_client(),
        }
    }

    fn http_client(&self) -> Result<&Client, DriveError> {
        self.client
            .as_ref()
            .ok_or_else(|| DriveError::failed("HTTP 클라이언트를 초기화하지 못했습니다."))
    }

    fn oauth_client(&self) -> Option<OAuthClient> {
        let doc = read_json(&self.client_path)?;
        let obj = doc.get("installed").or_else(|| doc.get("web"))?;
        let client_id = obj
            .get("client_id")
            .and_then(V::as_str)
            .filter(|s| !s.is_empty())?
            .to_owned();
        let client_secret = obj
            .get("client_secret")
            .and_then(V::as_str)
            .unwrap_or("")
            .to_owned();
        Some(OAuthClient {
            client_id,
            client_secret,
        })
    }

    fn redirect_uri(&self, port: u16) -> String {
        format!("http://127.0.0.1:{port}/api/drive/google/callback")
    }

    fn status(&self) -> V {
        let configured = self.oauth_client().is_some();
        let (connected, account, root_folder_id) = self
            .state
            .lock()
            .map(|guard| {
                let st = guard.token.as_ref();
                (
                    token_str(st, "refresh_token").is_some(),
                    token_str(st, "account"),
                    token_str(st, "rootFolderId"),
                )
            })
            .unwrap_or((false, None, None));
        json!({
            "configured": configured,
            "connected": connected,
            "account": account,
            "rootFolderId": root_folder_id,
            "clientPath": self.client_path.to_string_lossy(),
        })
    }

    fn begin_auth(&self, port: u16) -> Result<String, DriveError> {
        let client = self
            .oauth_client()
            .ok_or_else(|| DriveError::not_configured(&self.client_path))?;
        let nonce = random_hex(16)?;
        {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| DriveError::failed("상태 잠금에 실패했습니다."))?;
            guard.oauth_nonce = Some(nonce.clone());
        }
        let redirect = self.redirect_uri(port);
        let mut url = Url::parse(OAUTH_AUTH_URL)
            .map_err(|_| DriveError::failed("OAuth URL 생성에 실패했습니다."))?;
        {
            let mut qp = url.query_pairs_mut();
            qp.append_pair("client_id", &client.client_id);
            qp.append_pair("redirect_uri", &redirect);
            qp.append_pair("response_type", "code");
            qp.append_pair("scope", DRIVE_SCOPE);
            qp.append_pair("access_type", "offline");
            qp.append_pair("prompt", "consent");
            qp.append_pair("state", &nonce);
            if !self.google_account.is_empty() {
                qp.append_pair("login_hint", &self.google_account);
            }
        }
        Ok(url.into())
    }

    fn disconnect(&self) {
        if let Ok(mut guard) = self.state.lock() {
            guard.token = None;
        }
        let _ = fs::remove_file(&self.token_path);
    }

    fn has_refresh_token(&self) -> bool {
        self.state
            .lock()
            .is_ok_and(|guard| token_str(guard.token.as_ref(), "refresh_token").is_some())
    }

    async fn access_token(&self) -> Result<String, DriveError> {
        let refresh_token = {
            let guard = self
                .state
                .lock()
                .map_err(|_| DriveError::failed("상태 잠금에 실패했습니다."))?;
            let st = guard.token.as_ref();
            let Some(rt) = token_str(st, "refresh_token") else {
                return Err(DriveError::not_connected());
            };
            let expires_at = st
                .and_then(|m| m.get("expires_at"))
                .and_then(|v| v.as_f64().or_else(|| v.as_i64().map(|n| n as f64)))
                .unwrap_or(0.0);
            if let Some(at) = token_str(st, "access_token") {
                if expires_at > (now_ms() + 60_000) as f64 {
                    return Ok(at);
                }
            }
            rt
        };
        let oauth_client = self
            .oauth_client()
            .ok_or_else(|| DriveError::not_configured(&self.client_path))?;
        let body = encode_form(&[
            ("client_id", &oauth_client.client_id),
            ("client_secret", &oauth_client.client_secret),
            ("refresh_token", &refresh_token),
            ("grant_type", "refresh_token"),
        ]);
        let resp = self
            .http_client()?
            .post(format!("{}/token", self.oauth_base))
            .header(CONTENT_TYPE, "application/x-www-form-urlencoded")
            .body(body)
            .send()
            .await
            .map_err(|e| DriveError::failed(format!("토큰 갱신 실패: {e}")))?;
        let status = resp.status();
        let data = resp.json::<V>().await.unwrap_or_else(|_| json!({}));
        if !status.is_success() {
            return Err(DriveError::failed(format!(
                "토큰 갱신 실패: {}",
                oauth_error_message(&data, status.as_u16())
            )));
        }
        let access_token = data
            .get("access_token")
            .and_then(V::as_str)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| DriveError::failed("토큰 갱신 실패: access_token 누락"))?
            .to_owned();
        let next_expires_at = expires_at_ms(&data);
        let to_save = {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| DriveError::failed("상태 잠금에 실패했습니다."))?;
            if let Some(ref mut map) = guard.token {
                if token_str(Some(map), "refresh_token").as_deref() == Some(refresh_token.as_str())
                {
                    map.insert("access_token".to_owned(), json!(access_token));
                    map.insert("expires_at".to_owned(), json!(next_expires_at));
                    Some(V::Object(map.clone()))
                } else {
                    None
                }
            } else {
                None
            }
        };
        if let Some(doc) = to_save {
            write_json_atomic(&self.token_path, &doc, true)?;
        }
        Ok(access_token)
    }

    async fn drive_json(
        &self,
        method: reqwest::Method,
        url: Url,
        json_body: Option<&V>,
    ) -> Result<V, DriveError> {
        let tok = self.access_token().await?;
        let mut req = self
            .http_client()?
            .request(method, url)
            .header(AUTHORIZATION, format!("Bearer {tok}"));
        if let Some(body) = json_body {
            req = req.json(body);
        }
        let resp = req
            .send()
            .await
            .map_err(|e| DriveError::failed(format!("Google Drive 요청 실패: {e}")))?;
        let status = resp.status();
        let data = resp.json::<V>().await.unwrap_or_else(|_| json!({}));
        if !status.is_success() {
            let msg = json_error_message(&data, format!("Google Drive HTTP {}", status.as_u16()));
            return Err(DriveError::with_status(status.as_u16(), msg));
        }
        Ok(data)
    }

    async fn ensure_folder(&self, name: &str, parent_id: Option<&str>) -> Result<String, DriveError> {
        let escaped = escape_drive_query(name);
        let mut q_parts = vec![
            format!("name = '{escaped}'"),
            "mimeType = 'application/vnd.google-apps.folder'".to_owned(),
            "trashed = false".to_owned(),
        ];
        if let Some(pid) = parent_id {
            q_parts.push(format!("'{}' in parents", escape_drive_query(pid)));
        }
        let mut list_url = Url::parse(&format!("{}/files", self.drive_api_base))
            .map_err(|_| DriveError::failed("Drive URL 구성에 실패했습니다."))?;
        {
            let mut qp = list_url.query_pairs_mut();
            qp.append_pair("q", &q_parts.join(" and "));
            qp.append_pair("fields", "files(id,name)");
            qp.append_pair("pageSize", "1");
        }
        let found = self
            .drive_json(reqwest::Method::GET, list_url, None)
            .await?;
        if let Some(id) = found
            .get("files")
            .and_then(V::as_array)
            .and_then(|arr| arr.first())
            .and_then(|f| f.get("id"))
            .and_then(V::as_str)
            .filter(|s| !s.is_empty())
        {
            return Ok(id.to_owned());
        }
        let mut create_url = Url::parse(&format!("{}/files", self.drive_api_base))
            .map_err(|_| DriveError::failed("Drive URL 구성에 실패했습니다."))?;
        create_url
            .query_pairs_mut()
            .append_pair("fields", "id,name");
        let mut body = Map::new();
        body.insert("name".to_owned(), json!(name));
        body.insert(
            "mimeType".to_owned(),
            json!("application/vnd.google-apps.folder"),
        );
        if let Some(pid) = parent_id {
            body.insert("parents".to_owned(), json!([pid]));
        }
        let created = self
            .drive_json(reqwest::Method::POST, create_url, Some(&V::Object(body)))
            .await?;
        created
            .get("id")
            .and_then(V::as_str)
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
            .ok_or_else(|| DriveError::failed("Drive 폴더 ID를 받지 못했습니다."))
    }

    async fn ensure_root_folder(&self) -> Result<String, DriveError> {
        let cached = self
            .state
            .lock()
            .ok()
            .and_then(|guard| token_str(guard.token.as_ref(), "rootFolderId"));
        if let Some(root_id) = cached {
            if let Ok(mut check_url) = Url::parse(&format!(
                "{}/files/{}",
                self.drive_api_base,
                encode_segment(&root_id)
            )) {
                check_url
                    .query_pairs_mut()
                    .append_pair("fields", "id,trashed");
                if let Ok(check) = self
                    .drive_json(reqwest::Method::GET, check_url, None)
                    .await
                {
                    let id = check.get("id").and_then(V::as_str).filter(|s| !s.is_empty());
                    let trashed = check.get("trashed").and_then(V::as_bool).unwrap_or(false);
                    if let Some(id) = id {
                        if !trashed {
                            return Ok(id.to_owned());
                        }
                    }
                }
            }
        }
        let id = self.ensure_folder(ROOT_FOLDER_NAME, None).await?;
        let to_save = {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| DriveError::failed("상태 잠금에 실패했습니다."))?;
            let map = guard.token.get_or_insert_with(Map::new);
            map.insert("rootFolderId".to_owned(), json!(id));
            V::Object(map.clone())
        };
        write_json_atomic(&self.token_path, &to_save, true)?;
        Ok(id)
    }

    async fn upload_buffer(
        &self,
        file_id: Option<&str>,
        name: &str,
        mime: &str,
        buf: Vec<u8>,
        parent_id: Option<&str>,
    ) -> Result<V, DriveError> {
        let tok = self.access_token().await?;
        let mut meta = Map::new();
        meta.insert("name".to_owned(), json!(name));
        if file_id.is_none() {
            if let Some(pid) = parent_id {
                meta.insert("parents".to_owned(), json!([pid]));
            }
        }
        let meta_json = serde_json::to_string(&meta)
            .map_err(|e| DriveError::failed(format!("메타데이터 직렬화 실패: {e}")))?;
        let method = if file_id.is_some() {
            reqwest::Method::PATCH
        } else {
            reqwest::Method::POST
        };
        let target_base = match file_id {
            Some(id) => format!("{}/files/{}", self.upload_api_base, encode_segment(id)),
            None => format!("{}/files", self.upload_api_base),
        };

        if buf.len() <= MULTIPART_LIMIT {
            let boundary = format!("ach_{}", random_hex(12)?);
            let head = format!(
                "--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta_json}\r\n--{boundary}\r\nContent-Type: {mime}\r\n\r\n"
            );
            let tail = format!("\r\n--{boundary}--");
            let mut body = Vec::with_capacity(head.len() + buf.len() + tail.len());
            body.extend_from_slice(head.as_bytes());
            body.extend_from_slice(&buf);
            body.extend_from_slice(tail.as_bytes());
            let mut url = Url::parse(&target_base)
                .map_err(|_| DriveError::failed("Drive 업로드 URL 구성에 실패했습니다."))?;
            {
                let mut qp = url.query_pairs_mut();
                qp.append_pair("uploadType", "multipart");
                qp.append_pair("fields", "id,name,webViewLink");
            }
            let resp = self
                .http_client()?
                .request(method, url)
                .header(AUTHORIZATION, format!("Bearer {tok}"))
                .header(
                    CONTENT_TYPE,
                    format!("multipart/related; boundary={boundary}"),
                )
                .body(body)
                .send()
                .await
                .map_err(|e| DriveError::failed(format!("Drive 업로드 실패: {e}")))?;
            let status = resp.status();
            let data = resp.json::<V>().await.unwrap_or_else(|_| json!({}));
            if !status.is_success() {
                let msg = json_error_message(
                    &data,
                    format!("Drive 업로드 실패 ({})", status.as_u16()),
                );
                return Err(DriveError::with_status(status.as_u16(), msg));
            }
            return Ok(data);
        }

        let mut init_url = Url::parse(&target_base)
            .map_err(|_| DriveError::failed("Drive 업로드 URL 구성에 실패했습니다."))?;
        {
            let mut qp = init_url.query_pairs_mut();
            qp.append_pair("uploadType", "resumable");
            qp.append_pair("fields", "id,name,webViewLink");
        }
        let total_len = buf.len();
        let init = self
            .http_client()?
            .request(method, init_url)
            .header(AUTHORIZATION, format!("Bearer {tok}"))
            .header(CONTENT_TYPE, "application/json; charset=UTF-8")
            .header("x-upload-content-type", mime)
            .header("x-upload-content-length", total_len.to_string())
            .body(meta_json)
            .send()
            .await
            .map_err(|e| DriveError::failed(format!("Drive 대용량 업로드 세션 시작 실패: {e}")))?;
        let init_status = init.status();
        let session_uri = init
            .headers()
            .get(LOCATION)
            .and_then(|v| v.to_str().ok())
            .filter(|s| !s.is_empty())
            .map(str::to_owned);
        let Some(session_uri) = session_uri.filter(|_| init_status.is_success()) else {
            return Err(DriveError::failed(format!(
                "Drive 대용량 업로드 세션 시작 실패 ({})",
                init_status.as_u16()
            )));
        };
        let parsed_session = Url::parse(&session_uri)
            .map_err(|_| DriveError::failed("Drive 대용량 업로드 세션 URL이 올바르지 않습니다."))?;
        if parsed_session.scheme() != "https"
            && !(cfg!(test) && parsed_session.scheme() == "http")
        {
            return Err(DriveError::failed(
                "Drive 대용량 업로드 세션 URL은 HTTPS여야 합니다.",
            ));
        }
        let put = self
            .http_client()?
            .put(parsed_session)
            .header(CONTENT_TYPE, mime)
            .header(CONTENT_LENGTH, total_len.to_string())
            .body(buf)
            .send()
            .await
            .map_err(|e| DriveError::failed(format!("Drive 업로드 실패: {e}")))?;
        let put_status = put.status();
        let data = put.json::<V>().await.unwrap_or_else(|_| json!({}));
        if !put_status.is_success() {
            let msg = json_error_message(
                &data,
                format!("Drive 업로드 실패 ({})", put_status.as_u16()),
            );
            return Err(DriveError::with_status(put_status.as_u16(), msg));
        }
        Ok(data)
    }

    async fn upload_artifact(
        &self,
        file_path: &str,
        folder_name: &str,
        title: &str,
    ) -> Result<V, DriveError> {
        self.upload_checked(file_path, folder_name, title, None).await
    }

    async fn upload_checked(
        &self, file_path: &str, folder_name: &str, title: &str, expected: Option<&str>,
    ) -> Result<V, DriveError> {
        if !self.has_refresh_token() {
            return Err(DriveError::not_connected());
        }
        let Some(abs) = resolve_abs_path(&self.base_dir, file_path) else {
            return Err(DriveError::invalid("업로드할 파일을 찾을 수 없습니다."));
        };
        let meta = fs::metadata(&abs)
            .map_err(|_| DriveError::invalid("업로드할 파일을 찾을 수 없습니다."))?;
        if !meta.is_file() {
            return Err(DriveError::invalid("파일만 업로드할 수 있습니다."));
        }
        if is_sensitive_path(&abs)
            || fs::canonicalize(&abs).is_ok_and(|canon| is_sensitive_path(&canon))
        {
            return Err(DriveError::invalid(
                "보안상 민감 파일(.token, .env, 키 파일)은 Drive에 업로드할 수 없습니다.",
            ));
        }

        let ext = abs
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("");
        let mime = mime_for_ext(ext);
        let name = if !title.trim().is_empty() {
            title.trim().to_owned()
        } else {
            abs.file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("artifact")
                .to_owned()
        };
        let abs_for_read = abs.clone();
        let buf = tokio::task::spawn_blocking(move || fs::read(&abs_for_read))
            .await
            .map_err(|_| DriveError::failed("파일을 읽지 못했습니다."))?
            .map_err(|e| DriveError::failed(format!("파일을 읽지 못했습니다: {e}")))?;

        if let Some(expected) = expected {
            use sha2::{Digest, Sha256};
            if crate::hex(&Sha256::digest(&buf)) != expected {
                return Err(DriveError::invalid("백업이 변경되었습니다. 요약을 다시 확인하세요."));
            }
        }
        let root_id = self.ensure_root_folder().await?;
        let clean_folder = clean_folder_name(folder_name);
        let parent_id = if clean_folder.is_empty() {
            root_id
        } else {
            self.ensure_folder(&clean_folder, Some(&root_id)).await?
        };
        let key = abs.to_string_lossy().into_owned();
        let mut sync_map = read_json(&self.sync_path)
            .and_then(|v| v.as_object().cloned())
            .unwrap_or_default();
        let prev_file_id = sync_map
            .get(&key)
            .and_then(|v| v.get("fileId"))
            .and_then(V::as_str)
            .filter(|s| !s.is_empty())
            .map(str::to_owned);

        let mut uploaded: Option<V> = None;
        let mut updated = false;
        if let Some(prev_id) = prev_file_id {
            match self
                .upload_buffer(Some(&prev_id), &name, mime, buf.clone(), Some(&parent_id))
                .await
            {
                Ok(res) => {
                    uploaded = Some(res);
                    updated = true;
                }
                Err(err) if err.http_status == Some(404) => {}
                Err(err) => return Err(err),
            }
        }
        let uploaded = match uploaded {
            Some(res) => res,
            None => {
                self.upload_buffer(None, &name, mime, buf, Some(&parent_id))
                    .await?
            }
        };
        let file_id = uploaded
            .get("id")
            .and_then(V::as_str)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| DriveError::failed("Drive 업로드 응답에 파일 ID가 없습니다."))?
            .to_owned();
        let final_name = uploaded
            .get("name")
            .and_then(V::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or(&name)
            .to_owned();
        let web_view_link = uploaded
            .get("webViewLink")
            .and_then(V::as_str)
            .filter(|s| !s.is_empty())
            .map(str::to_owned);
        let folder_label = if clean_folder.is_empty() {
            ROOT_FOLDER_NAME.to_owned()
        } else {
            clean_folder
        };
        let size = meta.len();
        let mtime = mtime_ms(&meta);
        let uploaded_at = now_iso();
        let entry = json!({
            "fileId": file_id,
            "name": final_name,
            "webViewLink": web_view_link,
            "folderName": folder_label,
            "size": size,
            "mtimeMs": mtime,
            "uploadedAt": uploaded_at,
        });
        sync_map.insert(key, entry.clone());
        write_json_atomic(&self.sync_path, &V::Object(sync_map), false)?;
        let mut response = entry.as_object().cloned().unwrap_or_default();
        response.insert("ok".to_owned(), json!(true));
        response.insert("updated".to_owned(), json!(updated));
        Ok(V::Object(response))
    }

    async fn exchange_code(&self, code: &str, state: &str, port: u16) -> Result<Option<String>, DriveError> {
        {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| DriveError::failed("상태 잠금에 실패했습니다."))?;
            let valid = guard.oauth_nonce.as_deref().is_some_and(|expected| {
                !state.is_empty() && bool::from(state.as_bytes().ct_eq(expected.as_bytes()))
            });
            if !valid {
                return Err(DriveError::invalid(
                    "잘못된 요청입니다 (연결을 다시 시작하세요).",
                ));
            }
            guard.oauth_nonce = None;
        }
        let oauth_client = self
            .oauth_client()
            .ok_or_else(|| DriveError::not_configured(&self.client_path))?;
        let redirect = self.redirect_uri(port);
        let body = encode_form(&[
            ("code", code),
            ("client_id", &oauth_client.client_id),
            ("client_secret", &oauth_client.client_secret),
            ("redirect_uri", &redirect),
            ("grant_type", "authorization_code"),
        ]);
        let resp = self
            .http_client()?
            .post(format!("{}/token", self.oauth_base))
            .header(CONTENT_TYPE, "application/x-www-form-urlencoded")
            .body(body)
            .send()
            .await
            .map_err(|e| DriveError::failed(format!("토큰을 받지 못했습니다: {e}")))?;
        let status = resp.status();
        let data = resp.json::<V>().await.unwrap_or_else(|_| json!({}));
        let refresh_token = data
            .get("refresh_token")
            .and_then(V::as_str)
            .filter(|s| !s.is_empty())
            .map(str::to_owned);
        if !status.is_success() || refresh_token.is_none() {
            return Err(DriveError::failed(format!(
                "토큰을 받지 못했습니다: {}",
                oauth_error_message(&data, status.as_u16())
            )));
        }
        let mut next = Map::new();
        next.insert("refresh_token".to_owned(), json!(refresh_token));
        if let Some(at) = data.get("access_token").and_then(V::as_str) {
            next.insert("access_token".to_owned(), json!(at));
        }
        next.insert("expires_at".to_owned(), json!(expires_at_ms(&data)));
        next.insert("connectedAt".to_owned(), json!(now_iso()));
        {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| DriveError::failed("상태 잠금에 실패했습니다."))?;
            guard.token = Some(next);
        }
        let mut account: Option<String> = None;
        if let Ok(mut about_url) = Url::parse(&format!("{}/about", self.drive_api_base)) {
            about_url
                .query_pairs_mut()
                .append_pair("fields", "user(emailAddress)");
            if let Ok(about) = self
                .drive_json(reqwest::Method::GET, about_url, None)
                .await
            {
                account = about
                    .get("user")
                    .and_then(|u| u.get("emailAddress"))
                    .and_then(V::as_str)
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned);
            }
        }
        let to_save = {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| DriveError::failed("상태 잠금에 실패했습니다."))?;
            let map = guard.token.get_or_insert_with(Map::new);
            if let Some(ref email) = account {
                map.insert("account".to_owned(), json!(email));
            }
            V::Object(map.clone())
        };
        write_json_atomic(&self.token_path, &to_save, true)?;
        Ok(account)
    }
}

fn err_reply(status: StatusCode, msg: &str) -> Reply {
    (status, Json(json!({ "error": msg })))
}

async fn get_status() -> Reply {
    (StatusCode::OK, Json(SERVICE.status()))
}

async fn auth_handler(State(hub): State<Hub>, headers: HeaderMap) -> Reply {
    if !sessions::local(&headers) {
        return err_reply(StatusCode::FORBIDDEN, ERR_LOCAL);
    }
    match SERVICE.begin_auth(hub.port) {
        Ok(url) => (StatusCode::OK, Json(json!({ "url": url }))),
        Err(err) => (
            err.reply_status(),
            Json(json!({ "error": err.message, "code": err.code() })),
        ),
    }
}

async fn exchange_handler(State(hub): State<Hub>, headers: HeaderMap, body: Bytes) -> Reply {
    if !sessions::local(&headers) {
        return err_reply(StatusCode::FORBIDDEN, ERR_LOCAL);
    }
    let map = parse_body(&body);
    let raw_url = str_field(&map, "callbackUrl").trim();
    let parsed = match Url::parse(raw_url) {
        Ok(url) => url,
        Err(_) => {
            return err_reply(
                StatusCode::BAD_REQUEST,
                "콜백 URL을 해석하지 못했습니다.",
            );
        }
    };
    let mut code = String::new();
    let mut state = String::new();
    for (k, v) in parsed.query_pairs() {
        match k.as_ref() {
            "code" => code = v.into_owned(),
            "state" => state = v.into_owned(),
            _ => {}
        }
    }
    match SERVICE.exchange_code(&code, &state, hub.port).await {
        Ok(account) => (StatusCode::OK, Json(json!({ "ok": true, "account": account }))),
        Err(err) => err_reply(StatusCode::BAD_REQUEST, &err.message),
    }
}

async fn disconnect_handler(headers: HeaderMap) -> Reply {
    if !sessions::local(&headers) {
        return err_reply(StatusCode::FORBIDDEN, ERR_LOCAL);
    }
    SERVICE.disconnect();
    (StatusCode::OK, Json(json!({ "ok": true })))
}

async fn upload_handler(headers: HeaderMap, body: Bytes) -> Reply {
    if !sessions::local(&headers) {
        return err_reply(StatusCode::FORBIDDEN, ERR_LOCAL);
    }
    let map = parse_body(&body);
    let path = str_field(&map, "path");
    let folder_name = str_field(&map, "folderName");
    let title = str_field(&map, "title");
    let result = if let Some(backup) = map.get("backup") {
        let sha = backup["verifiedSha256"].as_str().unwrap_or_default();
        if backup["confirmed"] != true || sha.len() != 64 || !sha.bytes().all(|b| b.is_ascii_hexdigit()) {
            return err_reply(StatusCode::BAD_REQUEST, "백업 파일과 업로드 동의를 확인하세요.");
        }
        let b = backup.clone();
        let file = match tokio::task::spawn_blocking(move || sessions::backup::drive_file(&b)).await {
            Ok(Ok(file)) => file,
            _ => return err_reply(StatusCode::BAD_REQUEST, "선택한 백업 파일을 확인하세요."),
        };
        SERVICE.upload_checked(&file.to_string_lossy(), "Hub Session Backups", "", Some(sha)).await
    } else {
        SERVICE.upload_artifact(path, folder_name, title).await
    };
    match result {
        Ok(res) => (StatusCode::OK, Json(res)),
        Err(err) => (
            err.reply_status(),
            Json(json!({ "error": err.message, "code": err.code() })),
        ),
    }
}

async fn oauth_callback_handler(
    State(hub): State<Hub>,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    if let Some(error) = params.get("error").filter(|s| !s.is_empty()) {
        let msg = format!(
            "Google Drive 연결이 취소되었습니다: {}",
            html_escape(error)
        );
        return (StatusCode::BAD_REQUEST, Html(html_page(&msg))).into_response();
    }
    let code = params.get("code").map(String::as_str).unwrap_or("");
    let state = params.get("state").map(String::as_str).unwrap_or("");
    match SERVICE.exchange_code(code, state, hub.port).await {
        Ok(account) => {
            let escaped = html_escape(account.as_deref().unwrap_or(""));
            let msg = format!(
                "✔ Google Drive 연결됨 ({escaped})<br>이제 산출물 탭에서 원하는 파일을 선택해 Drive로 업로드할 수 있습니다."
            );
            (StatusCode::OK, Html(html_page(&msg))).into_response()
        }
        Err(err) => {
            let msg = html_escape(&err.message);
            (StatusCode::BAD_REQUEST, Html(html_page(&msg))).into_response()
        }
    }
}

pub(crate) fn router() -> Router<Hub> {
    Router::new()
        .route("/api/drive/status", get(get_status))
        .route("/api/drive/auth", get(auth_handler).post(auth_handler))
        .route("/api/drive/exchange", post(exchange_handler))
        .route("/api/drive/disconnect", post(disconnect_handler))
        .route("/api/drive/upload", post(upload_handler))
}

pub(crate) fn callback_route() -> Router<Hub> {
    Router::new().route("/api/drive/google/callback", get(oauth_callback_handler))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{extract::Path as AxumPath, routing::patch};
    use std::sync::Arc;
    use tokio::net::TcpListener;

    #[test]
    fn sensitive_path_rejects_secrets_and_allows_normal_files() {
        for bad in [
            ".token",
            "repo/.token",
            r"C:\hub\.token",
            ".env",
            ".env.local",
            "dir/.env.production",
            "data/secrets",
            "secrets",
            "id_rsa",
            "id_rsa.pub",
            "/home/u/.ssh/id_rsa_work",
            "server.key",
            "cert.pem",
            "store.pfx",
            "bundle.p12",
            r"C:\certs\SITE.PEM",
        ] {
            assert!(is_sensitive_path(Path::new(bad)), "expected reject: {bad}");
        }
        for good in [
            "report.md",
            "data/output.json",
            "my.token.txt",
            "environment.txt",
            "mysecrets.json",
            "monkey.png",
            "keynote.pdf",
        ] {
            assert!(!is_sensitive_path(Path::new(good)), "expected allow: {good}");
        }
    }

    #[test]
    fn mime_for_ext_covers_all_entries_and_fallback() {
        let cases = [
            (".md", "text/markdown; charset=utf-8"),
            ("txt", "text/plain; charset=utf-8"),
            (".JSON", "application/json; charset=utf-8"),
            (".csv", "text/csv; charset=utf-8"),
            (".html", "text/html; charset=utf-8"),
            (".png", "image/png"),
            (".jpg", "image/jpeg"),
            (".jpeg", "image/jpeg"),
            (".webp", "image/webp"),
            (".svg", "image/svg+xml"),
            (".pdf", "application/pdf"),
            (".mp4", "video/mp4"),
            (".zip", "application/zip"),
            (".bin", "application/octet-stream"),
            ("", "application/octet-stream"),
        ];
        for (ext, expected) in cases {
            assert_eq!(mime_for_ext(ext), expected, "ext={ext}");
        }
    }

    #[test]
    fn status_and_auth_generate_hex_nonce_and_require_client() {
        let dir = tempfile::tempdir().unwrap();
        let svc = DriveService::new(
            dir.path().to_path_buf(),
            "hint@example.com".to_owned(),
            DEFAULT_OAUTH_BASE.to_owned(),
            DEFAULT_DRIVE_API_BASE.to_owned(),
            DEFAULT_UPLOAD_API_BASE.to_owned(),
        );
        let init = svc.status();
        assert_eq!(init["configured"], false);
        assert_eq!(init["connected"], false);
        assert!(init["account"].is_null());
        assert_eq!(
            svc.begin_auth(7777).unwrap_err().kind,
            ErrorKind::NotConfigured
        );

        let client_doc = json!({
            "installed": {
                "client_id": "test-client-id",
                "client_secret": "test-client-secret"
            }
        });
        write_json_atomic(&svc.client_path, &client_doc, true).unwrap();
        assert_eq!(svc.status()["configured"], true);

        let url_str = svc.begin_auth(8899).unwrap();
        let parsed = Url::parse(&url_str).unwrap();
        assert_eq!(parsed.origin().ascii_serialization(), "https://accounts.google.com");
        let params: HashMap<_, _> = parsed.query_pairs().into_owned().collect();
        assert_eq!(params.get("client_id").map(String::as_str), Some("test-client-id"));
        assert_eq!(params.get("scope").map(String::as_str), Some(DRIVE_SCOPE));
        assert_eq!(
            params.get("redirect_uri").map(String::as_str),
            Some("http://127.0.0.1:8899/api/drive/google/callback")
        );
        assert_eq!(params.get("login_hint").map(String::as_str), Some("hint@example.com"));
        let state = params.get("state").unwrap();
        assert_eq!(state.len(), 32);
        assert!(state.bytes().all(|b| b.is_ascii_hexdigit()));
        assert_eq!(svc.state.lock().unwrap().oauth_nonce.as_deref(), Some(state.as_str()));
    }

    #[test]
    fn html_escape_escapes_special_chars() {
        assert_eq!(
            html_escape("<script>alert(\"x\" & 'y')</script>"),
            "&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;"
        );
    }

    #[derive(Default)]
    struct MockDriveState {
        folders: Vec<(String, String)>,
        upload_count: usize,
        patch_404_count: usize,
        last_multipart: String,
    }

    async fn mock_token(body: String) -> Json<V> {
        if body.contains("grant_type=authorization_code") {
            Json(json!({
                "access_token": "mock-access-1",
                "refresh_token": "mock-refresh-1",
                "expires_in": 3600
            }))
        } else {
            Json(json!({
                "access_token": "mock-access-refreshed",
                "expires_in": 3600
            }))
        }
    }

    async fn mock_about() -> Json<V> {
        Json(json!({ "user": { "emailAddress": "tester@example.com" } }))
    }

    async fn mock_list_files(
        axum::extract::State(st): axum::extract::State<Arc<Mutex<MockDriveState>>>,
        Query(q): Query<HashMap<String, String>>,
    ) -> Json<V> {
        let query = q.get("q").map(String::as_str).unwrap_or("");
        let guard = st.lock().unwrap();
        for (id, name) in &guard.folders {
            if query.contains(&format!("name = '{name}'")) {
                return Json(json!({ "files": [{ "id": id, "name": name }] }));
            }
        }
        Json(json!({ "files": [] }))
    }

    async fn mock_create_folder(
        axum::extract::State(st): axum::extract::State<Arc<Mutex<MockDriveState>>>,
        Json(body): Json<V>,
    ) -> Json<V> {
        let name = body["name"].as_str().unwrap_or("folder").to_owned();
        let mut guard = st.lock().unwrap();
        let id = format!("folder-{}", guard.folders.len() + 1);
        guard.folders.push((id.clone(), name.clone()));
        Json(json!({ "id": id, "name": name }))
    }

    async fn mock_get_file(AxumPath(id): AxumPath<String>) -> Json<V> {
        Json(json!({ "id": id, "trashed": false }))
    }

    async fn mock_upload_post(
        axum::extract::State(st): axum::extract::State<Arc<Mutex<MockDriveState>>>,
        headers: HeaderMap,
        body: Bytes,
    ) -> (StatusCode, Json<V>) {
        let ct = headers
            .get("content-type")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        assert!(ct.starts_with("multipart/related; boundary="), "ct={ct}");
        let mut guard = st.lock().unwrap();
        guard.upload_count += 1;
        guard.last_multipart = String::from_utf8_lossy(&body).into_owned();
        let id = format!("file-{}", guard.upload_count);
        (
            StatusCode::OK,
            Json(json!({
                "id": id,
                "name": "note.md",
                "webViewLink": format!("https://drive.google.com/file/d/{id}/view")
            })),
        )
    }

    async fn mock_upload_patch(
        axum::extract::State(st): axum::extract::State<Arc<Mutex<MockDriveState>>>,
        AxumPath(_id): AxumPath<String>,
    ) -> (StatusCode, Json<V>) {
        let mut guard = st.lock().unwrap();
        guard.patch_404_count += 1;
        (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": { "message": "File not found" } })),
        )
    }

    #[tokio::test]
    async fn mock_google_oauth_and_drive_upload_flow() {
        let mock_state = Arc::new(Mutex::new(MockDriveState::default()));
        let app = Router::new()
            .route("/oauth/token", post(mock_token))
            .route("/drive/v3/about", get(mock_about))
            .route(
                "/drive/v3/files",
                get(mock_list_files).post(mock_create_folder),
            )
            .route("/drive/v3/files/{id}", get(mock_get_file))
            .route("/upload/drive/v3/files", post(mock_upload_post))
            .route("/upload/drive/v3/files/{id}", patch(mock_upload_patch))
            .with_state(mock_state.clone());

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });

        let base = format!("http://127.0.0.1:{}", addr.port());
        let dir = tempfile::tempdir().unwrap();
        let svc = DriveService::new(
            dir.path().to_path_buf(),
            String::new(),
            format!("{base}/oauth"),
            format!("{base}/drive/v3"),
            format!("{base}/upload/drive/v3"),
        );
        write_json_atomic(
            &svc.client_path,
            &json!({ "web": { "client_id": "cid", "client_secret": "csec" } }),
            true,
        )
        .unwrap();

        // Missing token -> NOT_CONNECTED
        let note_path = dir.path().join("note.md");
        fs::write(&note_path, "# Hello Drive\n").unwrap();
        assert_eq!(
            svc.upload_artifact(note_path.to_str().unwrap(), "", "")
                .await
                .unwrap_err()
                .kind,
            ErrorKind::NotConnected
        );

        // Auth + bad state rejected without consuming nonce
        let auth_url = svc.begin_auth(7777).unwrap();
        let state = Url::parse(&auth_url)
            .unwrap()
            .query_pairs()
            .find(|(k, _)| k == "state")
            .map(|(_, v)| v.into_owned())
            .unwrap();
        assert!(svc.exchange_code("code-1", "wrong-state", 7777).await.is_err());

        // Valid exchange succeeds and fetches email
        let account = svc.exchange_code("code-1", &state, 7777).await.unwrap();
        assert_eq!(account.as_deref(), Some("tester@example.com"));
        assert_eq!(svc.status()["connected"], true);
        assert_eq!(svc.status()["account"], "tester@example.com");
        assert!(svc.token_path.exists());

        // A changed backup must fail before any remote folder or file is created.
        let file = note_path.to_str().unwrap();
        let stale = "0".repeat(64);
        assert!(svc.upload_checked(file, "Backups", "", Some(&stale)).await.is_err());
        assert!(!svc.sync_path.exists());
        let digest = crate::hex(&<sha2::Sha256 as sha2::Digest>::digest(fs::read(file).unwrap()));

        // First upload creates root folder and uploads multipart payload
        let first = svc
            .upload_checked(file, "Sub/Dir", "note.md", Some(&digest))
            .await
            .unwrap();
        assert_eq!(first["ok"], true);
        assert_eq!(first["updated"], false);
        assert_eq!(first["fileId"], "file-1");
        assert_eq!(first["folderName"], "Sub_Dir");
        assert!(svc.sync_path.exists());
        {
            let guard = mock_state.lock().unwrap();
            assert!(guard.last_multipart.contains("# Hello Drive"));
            assert!(guard.last_multipart.contains("text/markdown; charset=utf-8"));
        }

        // Second upload tries PATCH file-1, gets 404, falls back to POST create (file-2)
        let second = svc
            .upload_artifact(note_path.to_str().unwrap(), "Sub/Dir", "note.md")
            .await
            .unwrap();
        assert_eq!(second["ok"], true);
        assert_eq!(second["updated"], false);
        assert_eq!(second["fileId"], "file-2");
        assert_eq!(mock_state.lock().unwrap().patch_404_count, 1);

        // Sensitive file rejected even when connected
        let env_path = dir.path().join(".env");
        fs::write(&env_path, "SECRET=1").unwrap();
        assert_eq!(
            svc.upload_artifact(env_path.to_str().unwrap(), "", "")
                .await
                .unwrap_err()
                .kind,
            ErrorKind::InvalidInput
        );

        // Disconnect clears state and unlinks token file
        svc.disconnect();
        assert_eq!(svc.status()["connected"], false);
        assert!(!svc.token_path.exists());

        server.abort();
    }
}
