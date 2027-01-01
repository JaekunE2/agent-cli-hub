use axum::{
    Json,
    body::Bytes,
    extract::State,
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use image::{ImageFormat, ImageReader, Limits};
use regex::Regex;
use reqwest::{Url, redirect::Policy};
use serde_json::{Value, json};
use std::{
    borrow::Cow,
    fs::{self, File},
    io::{Cursor, Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::LazyLock,
    time::Duration,
};
use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

mod delivery;
mod webp;

const MAX_LOG_TAIL_BYTES: u64 = 256 * 1024;
const MAX_ATTACHMENTS: usize = 3;
const MAX_ATTACHMENT_BYTES: usize = 5 * 1024 * 1024;
const MAX_IMAGE_DIM: u32 = 4096;
const MAX_ZIP_BYTES: usize = 4 * 1024 * 1024;
const MAX_NOTE_CHARS: usize = 16 * 1024;
const MAX_TITLE_CHARS: usize = 200;
const STAGED_CHBOOK_PATH: &str = "data/diagnostics-chbook-staged.json";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum AllowedImageFormat {
    Png,
    Jpeg,
    Webp,
}

impl AllowedImageFormat {
    fn ext(self) -> &'static str {
        match self {
            Self::Png => "png",
            Self::Jpeg => "jpg",
            Self::Webp => "webp",
        }
    }

    fn mime(self) -> &'static str {
        match self {
            Self::Png => "image/png",
            Self::Jpeg => "image/jpeg",
            Self::Webp => "image/webp",
        }
    }

    fn from_magic(bytes: &[u8]) -> Option<Self> {
        if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
            Some(Self::Png)
        } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
            Some(Self::Jpeg)
        } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
            Some(Self::Webp)
        } else {
            None
        }
    }

    fn from_ext(name: &str) -> Option<Self> {
        let lower = name.trim().to_ascii_lowercase();
        if lower.ends_with(".png") {
            Some(Self::Png)
        } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
            Some(Self::Jpeg)
        } else if lower.ends_with(".webp") {
            Some(Self::Webp)
        } else {
            None
        }
    }

    fn from_mime(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "image/png" => Some(Self::Png),
            "image/jpeg" | "image/jpg" => Some(Self::Jpeg),
            "image/webp" => Some(Self::Webp),
            _ => None,
        }
    }
}

struct ValidatedAttachment {
    zip_name: String,
    bytes: Vec<u8>,
}

static EXTRA_SCRUB_RULES: LazyLock<Vec<(Regex, &'static str)>> = LazyLock::new(|| {
    [
        (
            r"(?i)(authorization\s*[:=]\s*['\x22]?(?:basic|bearer|token)\s+)[^\s'\x22,;}\]]+",
            "$1[REDACTED]",
        ),
        (
            r"(?i)(discord(?:app)?\.com/api/webhooks/)\d+/[A-Za-z0-9_-]+",
            "$1[REDACTED_WEBHOOK]",
        ),
        (
            r"(?i)(/bot)\d{6,}:[A-Za-z0-9_-]{20,}",
            "$1[REDACTED_BOT_TOKEN]",
        ),
        (
            r"(?i)(\.token\b[^\r\n]{0,20}?[:=]\s*['\x22]?)[^\s'\x22,;}\]]+",
            "$1[REDACTED]",
        ),
        (
            r"(?i)\b(token\s*[:=]\s*['\x22]?)[^\s'\x22,;}\]]{8,}",
            "$1[REDACTED]",
        ),
        (r"(?i)[A-Z]:\\\\Users\\\\[^\\\\/'\x22\s:,;}\]]+", "<USER_HOME>"),
        (r"(?i)[A-Z]:\\Users\\[^\\/'\x22\s:,;}\]]+", "<USER_HOME>"),
        (r"(?i)[A-Z]:/Users/[^/'\x22\s:,;}\]]+", "<USER_HOME>"),
        (r"/Users/[^/'\x22\s:,;}\]]+", "<USER_HOME>"),
        (r"/home/[^/'\x22\s:,;}\]]+", "<USER_HOME>"),
    ]
    .into_iter()
    .map(|(pat, repl)| (Regex::new(pat).expect("valid scrub regex"), repl))
    .collect()
});

fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn truncate_chars(s: &str, max_chars: usize) -> String {
    s.chars().take(max_chars).collect()
}

/// Scrub secrets, tokens, keys, passwords, and user home paths.
pub(crate) fn scrub(input: &str, hub_token: &str) -> (String, usize) {
    let mut count = 0usize;
    let first = crate::redaction::clean(input, hub_token);
    if first != input {
        count += 1;
    }
    let mut out = first;
    for (re, repl) in EXTRA_SCRUB_RULES.iter() {
        let matches = re.find_iter(&out).count();
        if matches > 0 {
            if let Cow::Owned(replaced) = re.replace_all(&out, *repl) {
                out = replaced;
                count += matches;
            }
        }
    }
    for var in ["USERPROFILE", "HOME"] {
        if let Ok(home) = std::env::var(var) {
            let trimmed = home.trim().trim_end_matches(['\\', '/']);
            if trimmed.len() >= 4 {
                let forms = [
                    trimmed.to_owned(),
                    trimmed.replace('\\', "\\\\"),
                    trimmed.replace('\\', "/"),
                ];
                for form in forms {
                    if out.contains(&form) {
                        let hits = out.matches(&form).count();
                        out = out.replace(&form, "<USER_HOME>");
                        count += hits;
                    }
                }
            }
        }
    }
    static EXTRA: LazyLock<Vec<Regex>> = LazyLock::new(|| [
        r#"(?i)\b(?:bearer|basic)\s+[^\s,'";]+"#,
        r#"(?i)(?:\.token\b|\b(?:x-token|api[_ -]?key|client[_-]?secret|(?:access|auth|refresh)[_-]?token|secret|password|passwd|token|비밀번호|암호)\b)["']?\s*[:=]\s*(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;}\]]+)"#,
        r"(?i)\.token\b",
        r"(?i)\b(?:set-cookie|cookie)\s*:[^\r\n]+",
        r"(?i)(?:<USER_HOME>|\b[a-z]:[\\/]|\\\\[a-z0-9_-]+\\|/(?:mnt|srv|data|opt|private|root|var|tmp)/)[^\r\n]*",
        r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b",
        r"(?i)https?://[^\s]+(?:@|\?)[^\s]+",
    ].into_iter().map(|pattern|Regex::new(pattern).unwrap()).collect());
    for re in EXTRA.iter(){
        if let Cow::Owned(value)=re.replace_all(&out,"[REDACTED]"){
            out=value;
            count+=1;
        }
    }
    (out, count)
}

fn read_log_tail(path: &Path, max_bytes: u64) -> (String, bool) {
    if !fs::symlink_metadata(path).is_ok_and(|m|m.is_file()){return (String::new(),false)}
    let Ok(mut file) = File::open(path) else {
        return (String::new(), false);
    };
    let Ok(meta) = file.metadata() else {
        return (String::new(), false);
    };
    if !meta.is_file() {
        return (String::new(), false);
    }
    let len = meta.len();
    let truncated = len > max_bytes;
    let start = len.saturating_sub(max_bytes);
    if start > 0 && file.seek(SeekFrom::Start(start)).is_err() {
        return (String::new(), false);
    }
    let mut buf = Vec::with_capacity((len - start) as usize);
    if file.take(max_bytes).read_to_end(&mut buf).is_err() {
        return (String::new(), false);
    }
    let mut text = String::from_utf8_lossy(&buf).into_owned();
    if truncated {
        text = text.split_once('\n').map_or_else(String::new,|(_,tail)|tail.to_owned());
    }
    (text, truncated)
}

fn validated_image(bytes: Vec<u8>, fmt: AllowedImageFormat) -> Result<Vec<u8>, &'static str> {
    match fmt {
        AllowedImageFormat::Png | AllowedImageFormat::Jpeg => {
            let expected = match fmt {
                AllowedImageFormat::Png => ImageFormat::Png,
                AllowedImageFormat::Jpeg => ImageFormat::Jpeg,
                AllowedImageFormat::Webp => unreachable!(),
            };
            let mut reader = ImageReader::new(Cursor::new(&bytes))
                .with_guessed_format()
                .map_err(|_| "이미지 형식을 판별할 수 없습니다.")?;
            if reader.format() != Some(expected) {
                return Err("이미지 헤더가 파일 형식과 일치하지 않습니다.");
            }
            let mut limits = Limits::default();
            limits.max_image_width = Some(MAX_IMAGE_DIM);
            limits.max_image_height = Some(MAX_IMAGE_DIM);
            limits.max_alloc = Some(64 << 20);
            reader.limits(limits);
            let image = reader.decode().map_err(|_| "손상되었거나 크기 제한을 초과한 이미지입니다.")?;
            // Re-encode pixels only. Strip EXIF, comments and any bytes after the image.
            let mut result = Cursor::new(Vec::new());
            image.write_to(&mut result, expected).map_err(|_| "이미지를 정리하지 못했습니다.")?;
            return Ok(result.into_inner())
        }
        AllowedImageFormat::Webp => {
            webp::clean(&bytes).ok_or("손상되었거나 해상도 제한을 초과한 WebP입니다. 정지 화면을 PNG로 다시 저장하세요.")
        }
    }
}

fn parse_attachments(raw: Option<&Value>) -> Result<Vec<ValidatedAttachment>, String> {
    let Some(val) = raw else {
        return Ok(Vec::new());
    };
    if val.is_null() {
        return Ok(Vec::new());
    }
    let Some(list) = val.as_array() else {
        return Err("attachments는 배열이어야 합니다.".to_owned());
    };
    if list.len() > MAX_ATTACHMENTS {
        return Err(format!("첨부 이미지는 최대 {MAX_ATTACHMENTS}개까지 허용됩니다."));
    }
    let mut out = Vec::with_capacity(list.len());
    for (idx, item) in list.iter().enumerate() {
        let Some(obj) = item.as_object() else {
            return Err("첨부 이미지 항목 형식이 올바르지 않습니다.".to_owned());
        };
        let name = obj
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim();
        let data_b64_raw = obj
            .get("dataBase64")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim();
        if data_b64_raw.is_empty() {
            return Err("첨부 이미지 데이터가 비어 있습니다.".to_owned());
        }
        let (data_url_mime, b64_payload) = match data_b64_raw.split_once(";base64,") {
            Some((prefix, rest)) => (prefix.strip_prefix("data:"), rest.trim()),
            None => (None, data_b64_raw),
        };
        let compact_b64: String = b64_payload
            .chars()
            .filter(|c| !c.is_ascii_whitespace())
            .collect();
        // Reject oversized base64 before allocating decoded output buffer.
        let estimated_max = (compact_b64.len() / 4).saturating_mul(3) + 3;
        if estimated_max > MAX_ATTACHMENT_BYTES + 16 {
            return Err("첨부 이미지는 파일당 최대 5 MiB까지 허용됩니다.".to_owned());
        }
        let bytes = STANDARD
            .decode(compact_b64.as_bytes())
            .map_err(|_| "첨부 이미지의 base64 데이터가 올바르지 않습니다.".to_owned())?;
        if bytes.is_empty() || bytes.len() > MAX_ATTACHMENT_BYTES {
            return Err("첨부 이미지는 파일당 최대 5 MiB까지 허용됩니다.".to_owned());
        }
        let detected = AllowedImageFormat::from_magic(&bytes)
            .ok_or_else(|| "허용되지 않거나 위조된 이미지 형식입니다. (PNG/JPEG/WebP만 지원)".to_owned())?;
        if !name.is_empty() {
            let ext_fmt = AllowedImageFormat::from_ext(name)
                .ok_or_else(|| "허용되지 않는 이미지 확장자입니다. (png/jpg/jpeg/webp만 지원)".to_owned())?;
            if ext_fmt != detected {
                return Err("위조된 이미지 파일입니다. 확장자와 실제 파일 형식이 다릅니다.".to_owned());
            }
        }
        if let Some(mime_raw) = obj.get("mime").and_then(Value::as_str).filter(|s| !s.trim().is_empty()) {
            let mime_fmt = AllowedImageFormat::from_mime(mime_raw)
                .ok_or_else(|| "허용되지 않는 이미지 MIME 타입입니다.".to_owned())?;
            if mime_fmt != detected {
                return Err("첨부 이미지 MIME 타입과 실제 파일 형식이 다릅니다.".to_owned());
            }
        }
        if let Some(prefix_mime) = data_url_mime {
            if let Some(prefix_fmt) = AllowedImageFormat::from_mime(prefix_mime) {
                if prefix_fmt != detected {
                    return Err("데이터 URL 형식과 실제 이미지 형식이 다릅니다.".to_owned());
                }
            } else {
                return Err("허용되지 않는 이미지 데이터 URL 형식입니다.".to_owned());
            }
        }
        let bytes = validated_image(bytes, detected).map_err(str::to_owned)?;
        if bytes.len() > MAX_ATTACHMENT_BYTES {
            return Err("정리한 이미지가 5 MiB를 초과했습니다.".to_owned());
        }
        let _ = detected.mime();
        out.push(ValidatedAttachment {
            zip_name: format!("attachments/attachment-{}.{}", idx + 1, detected.ext()),
            bytes,
        });
    }
    Ok(out)
}

fn build_report_zip(
    summary: &Value,
    sanitized_log: &str,
    attachments: &[ValidatedAttachment],
) -> Result<Vec<u8>, String> {
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    let opts = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .compression_level(Some(6));

    let summary_bytes = serde_json::to_vec_pretty(summary)
        .map_err(|_| "진단 요약 직렬화에 실패했습니다.".to_owned())?;
    writer
        .start_file("summary.json", opts)
        .map_err(|_| "진단 압축 파일 생성에 실패했습니다.".to_owned())?;
    writer
        .write_all(&summary_bytes)
        .map_err(|_| "진단 요약 기록에 실패했습니다.".to_owned())?;

    writer
        .start_file("server.log.tail.txt", opts)
        .map_err(|_| "로그 파일 항목 생성에 실패했습니다.".to_owned())?;
    writer
        .write_all(sanitized_log.as_bytes())
        .map_err(|_| "로그 데이터 기록에 실패했습니다.".to_owned())?;

    for att in attachments {
        writer
            .start_file(&att.zip_name, opts)
            .map_err(|_| "첨부 이미지 항목 생성에 실패했습니다.".to_owned())?;
        writer
            .write_all(&att.bytes)
            .map_err(|_| "첨부 이미지 기록에 실패했습니다.".to_owned())?;
    }

    let cursor = writer
        .finish()
        .map_err(|_| "진단 압축 파일 마무리에 실패했습니다.".to_owned())?;
    let bytes = cursor.into_inner();
    if bytes.len() > MAX_ZIP_BYTES {
        return Err("진단 리포트 압축 파일이 4 MiB 제한을 초과했습니다.".to_owned());
    }
    Ok(bytes)
}

fn stage_chbook_report(title: &str, note: &str, zip_bytes: usize, attachment_count: usize) -> Value {
    let id = crate::schedule_write::new_uuid().unwrap_or_else(|_| crate::usage::millis().to_string());
    let payload = json!({
        "id": id,
        "title": title,
        "note": note,
        "zipBytes": zip_bytes,
        "attachmentCount": attachment_count,
        "stagedAt": now_iso(),
        "status": "staged",
    });
    let path = PathBuf::from(STAGED_CHBOOK_PATH);
    let Some(parent) = path.parent() else {
        return json!({ "staged": false, "error": "CHBook 스테이징 경로가 올바르지 않습니다." });
    };
    if let Err(_) = fs::create_dir_all(parent) {
        return json!({ "staged": false, "error": "CHBook 스테이징 디렉터리를 만들 수 없습니다." });
    }
    let write_res = (|| -> Result<(), std::io::Error> {
        let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
        let encoded = serde_json::to_vec_pretty(&payload)
            .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
        tmp.write_all(&encoded)?;
        tmp.as_file().sync_all()?;
        tmp.persist(&path).map_err(|e| e.error)?;
        Ok(())
    })();
    match write_res {
        Ok(()) => json!({ "staged": true, "id": id, "path": STAGED_CHBOOK_PATH }),
        Err(_) => json!({ "staged": false, "error": "CHBook 스테이징 파일 저장에 실패했습니다." }),
    }
}

fn read_configured_discord_webhook() -> Option<String> {
    if let Ok(raw) = fs::read_to_string("data/webhooks.json") {
        if let Ok(v) = serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')) {
            if let Some(s) = v.get("discord").and_then(Value::as_str) {
                let trimmed = s.trim();
                if !trimmed.is_empty() {
                    return Some(trimmed.to_owned());
                }
            }
        }
    }
    if let Ok(raw) = fs::read_to_string("config.json") {
        if let Ok(v) = serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')) {
            if let Some(s) = v
                .get("webhooks")
                .and_then(|w| w.get("discord"))
                .and_then(Value::as_str)
            {
                let trimmed = s.trim();
                if !trimmed.is_empty() {
                    return Some(trimmed.to_owned());
                }
            }
        }
    }
    None
}

fn validate_discord_webhook(raw: &str, allow_local: bool) -> Result<Url, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Discord 웹훅 주소가 설정되지 않았습니다.");
    }
    let url = Url::parse(trimmed).map_err(|_| "Discord 웹훅 주소 형식이 올바르지 않습니다.")?;
    if !url.username().is_empty() || url.password().is_some() {
        return Err("Discord 웹훅 주소에 자격증명을 포함할 수 없습니다.");
    }
    let host = url.host_str().unwrap_or("");
    if allow_local && url.scheme() == "http" && matches!(host, "127.0.0.1" | "localhost") {
        return Ok(url);
    }
    if url.scheme() != "https"
        || host != "discord.com"
        || url.port().is_some()
        || !url.path().starts_with("/api/webhooks/")
    {
        return Err("허용되지 않는 Discord 웹훅 주소입니다.");
    }
    let tail = url.path().trim_start_matches("/api/webhooks/");
    let mut parts = tail.split('/');
    let id = parts.next().unwrap_or("");
    let tok = parts.next().unwrap_or("");
    if id.is_empty() || tok.is_empty() || parts.next().is_some() || url.fragment().is_some()
        || !id.bytes().all(|b|b.is_ascii_digit())
        || !tok.bytes().all(|b|b.is_ascii_alphanumeric() || matches!(b,b'_'|b'-')) {
        return Err("Discord 웹훅 경로가 올바르지 않습니다.");
    }
    Ok(url)
}

fn build_multipart_body(boundary: &str, payload_json: &Value, zip_bytes: &[u8]) -> Vec<u8> {
    let json_bytes = serde_json::to_vec(payload_json).unwrap_or_else(|_| b"{}".to_vec());
    let mut body = Vec::with_capacity(json_bytes.len() + zip_bytes.len() + 512);
    body.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
    body.extend_from_slice(b"Content-Disposition: form-data; name=\"payload_json\"\r\n");
    body.extend_from_slice(b"Content-Type: application/json; charset=utf-8\r\n\r\n");
    body.extend_from_slice(&json_bytes);
    body.extend_from_slice(b"\r\n");

    body.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
    body.extend_from_slice(
        b"Content-Disposition: form-data; name=\"files[0]\"; filename=\"hub-diagnostics.zip\"\r\n",
    );
    body.extend_from_slice(b"Content-Type: application/zip\r\n\r\n");
    body.extend_from_slice(zip_bytes);
    body.extend_from_slice(b"\r\n");

    body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
    body
}

async fn send_discord_report(
    webhook_url: Option<String>,
    summary_text: String,
    zip_bytes: Vec<u8>,
) -> Value {
    let allow_local = std::env::var("HUB_DISCORD_WEBHOOK_ALLOW_LOCAL")
        .ok()
        .as_deref()
        == Some("1");
    let raw_url = webhook_url
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty())
        .or_else(read_configured_discord_webhook);
    let Some(raw_url) = raw_url else {
        return json!({ "sent": false, "error": "Discord 웹훅 주소가 설정되지 않았습니다." });
    };
    let url = match validate_discord_webhook(&raw_url, allow_local) {
        Ok(u) => u,
        Err(msg) => return json!({ "sent": false, "error": msg }),
    };
    let boundary = format!(
        "----AgentCliHubDiag{}",
        crate::schedule_write::new_uuid()
            .unwrap_or_else(|_| crate::usage::millis().to_string())
            .replace('-', "")
    );
    let content = truncate_chars(&summary_text, 1900);
    let payload_json = json!({
        "content": content,
        "allowed_mentions": { "parse": [] },
    });
    let multipart = build_multipart_body(&boundary, &payload_json, &zip_bytes);
    let builder = reqwest::Client::builder();
    let builder = if url.scheme()=="http"{builder.no_proxy()}else{builder};
    let client = match builder.redirect(Policy::none())
        .timeout(Duration::from_secs(10))
        .build()
    {
        Ok(c) => c,
        Err(_) => {
            return json!({ "sent": false, "error": "Discord HTTP 클라이언트를 만들 수 없습니다." });
        }
    };
    match client
        .post(url)
        .header("Content-Type", format!("multipart/form-data; boundary={boundary}"))
        .body(multipart)
        .send()
        .await
    {
        Ok(res) => {
            let status = res.status().as_u16();
            let sent = res.status().is_success();
            if sent {
                json!({ "sent": true, "status": status })
            } else {
                json!({ "sent": false, "status": status, "error": format!("Discord 응답 오류 (HTTP {status})") })
            }
        }
        Err(_) => json!({ "sent": false, "status": 0, "error": "Discord 전송에 실패했습니다." }),
    }
}

fn bad_request(msg: impl Into<String>) -> Response {
    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "ok": false, "error": msg.into() })),
    )
        .into_response()
}

/// Handles `POST /api/diagnostics/report`.
pub async fn handler(State(hub): State<crate::Hub>, headers: HeaderMap, body: Bytes) -> Response {
    if !crate::sessions::local(&headers){
        return (StatusCode::FORBIDDEN,Json(json!({"error":"허브 PC에서만 진단을 보낼 수 있습니다."}))).into_response()
    }
    let parsed: Value = if body.iter().all(|b| b.is_ascii_whitespace()) {
        json!({})
    } else {
        match serde_json::from_slice::<Value>(&body) {
            Ok(v) if v.is_object() => v,
            _ => return bad_request("잘못된 JSON 요청입니다."),
        }
    };

    let stage_chbook = parsed["stageChbook"] == true;
    let send_discord = parsed["sendDiscord"] == true;
    let publish = parsed["publishChbook"] == true;
    let delivery = parsed["requestId"].as_str();
    if publish && (!stage_chbook || parsed["confirmed"]!=true || delivery.is_none()){
        return bad_request("CHBook에 등록할 요약을 먼저 확인하세요.")
    }
    if delivery.is_some_and(|id| !(16..=64).contains(&id.len()) ||
        !id.bytes().all(|b|b.is_ascii_alphanumeric() || b==b'-')){
        return bad_request("요청 식별자가 올바르지 않습니다.")
    }
    let include_logs = parsed.get("includeLogs").and_then(Value::as_bool).unwrap_or(true);
    let webhook_override = parsed["webhookUrl"].as_str().map(str::to_owned);
    let raw_title = parsed["title"].as_str().unwrap_or("Agent CLI Hub 진단 리포트");
    let raw_note = parsed["note"]
        .as_str()
        .or_else(|| parsed["message"].as_str())
        .or_else(|| parsed["description"].as_str())
        .unwrap_or("");
    let raw_attachments = parsed.get("attachments").cloned();

    if raw_title.chars().count()>MAX_TITLE_CHARS || raw_note.chars().count()>MAX_NOTE_CHARS{
        return bad_request("제목이나 설명이 너무 깁니다.")
    }
    let title_input = raw_title.to_owned();
    let note_input = raw_note.to_owned();
    let hub_token = hub.auth.token.clone();

    let prepared = tokio::task::spawn_blocking(move || -> Result<_, String> {
        let attachments = parse_attachments(raw_attachments.as_ref())?;
        let mut total_scrubbed = 0usize;

        let (title, c1) = scrub(&title_input, &hub_token);
        let (note, c2) = scrub(&note_input, &hub_token);
        total_scrubbed += c1 + c2;

        let (log_tail, log_truncated) = if include_logs {
            let (raw_log, trunc) = read_log_tail(Path::new("server.log"), MAX_LOG_TAIL_BYTES);
            let (clean_log, c3) = scrub(&raw_log, &hub_token);
            total_scrubbed += c3;
            (clean_log, trunc)
        } else {
            (String::new(), false)
        };

        let latest_raw = super::latest();
        let (latest_clean_str, c4) = scrub(&latest_raw.to_string(), &hub_token);
        total_scrubbed += c4;
        let latest_clean: Value = serde_json::from_str(&latest_clean_str).unwrap_or(Value::Null);

        let (running_hash, disk_hash, restart_pending) =
            crate::dashboard::home::integrity::binary_status();
        let version = crate::store::hub_version();
        let summary = json!({
            "generatedAt": now_iso(),
            "version": version,
            "os": std::env::consts::OS,
            "arch": std::env::consts::ARCH,
            "restartPending": restart_pending,
            "runningHash": running_hash,
            "diskHash": disk_hash,
            "title": title,
            "note": note,
            "latestError": latest_clean,
            "logTruncated": log_truncated,
            "scrubbedCount": total_scrubbed,
            "attachmentCount": attachments.len(),
        });

        let zip_bytes = build_report_zip(&summary, &log_tail, &attachments)?;
        let discord_text = if note.is_empty() {
            format!(
                "**{title}**\n버전: v{version} · OS: {}/{}\n재시작 필요: {restart_pending}\n첨부: {}개 · 마스킹: {total_scrubbed}건",
                std::env::consts::OS,
                std::env::consts::ARCH,
                attachments.len()
            )
        } else {
            format!(
                "**{title}**\n버전: v{version} · OS: {}/{}\n재시작 필요: {restart_pending}\n첨부: {}개 · 마스킹: {total_scrubbed}건\n\n{note}",
                std::env::consts::OS,
                std::env::consts::ARCH,
                attachments.len()
            )
        };

        Ok((zip_bytes, total_scrubbed, attachments.len(), title, note, discord_text))
    })
    .await;

    let (zip_bytes, scrubbed_count, attachment_count, title, note, discord_text) = match prepared {
        Ok(Ok(val)) => val,
        Ok(Err(msg)) => return bad_request(msg),
        Err(_) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "ok": false, "error": "진단 리포트 생성에 실패했습니다." })),
            )
                .into_response();
        }
    };

    if (publish || send_discord) && delivery.is_some_and(|id|!delivery::claim(id)){
        return (StatusCode::CONFLICT,Json(json!({"error":"이미 전송을 요청했습니다. 등록 결과를 확인하세요."}))).into_response()
    }
    let zip_len = zip_bytes.len();
    let chbook = if stage_chbook {
        delivery::stage(&headers, &title, &note, zip_len, attachment_count, publish).await
    } else {
        json!({ "staged": false })
    };
    let draft = if parsed["mailDraft"]==true {
        json!({"subject":title.replace(['\r','\n']," "),"body":truncate_chars(&discord_text,1200)})
    } else {Value::Null};
    let discord = if !send_discord {
        json!({"sent":false})
    } else if stage_chbook && chbook["staged"]!=true || publish && chbook["posted"]!=true {
        json!({"sent":false,"skipped":true,"reason":"CHBook 등록 결과를 먼저 확인하세요."})
    } else {
        send_discord_report(webhook_override, discord_text, zip_bytes).await
    };

    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "zipBytes": zip_len,
            "scrubbedCount": scrubbed_count,
            "attachmentCount": attachment_count,
            "chbook": chbook,
            "mailDraft": draft,
            "discord": discord,
        })),
    )
        .into_response()
}

#[cfg(test)]
mod guards;
#[cfg(test)]
mod tests {
    use super::*;
    use zip::{ZipArchive, ZipReadOptions};

    pub(super) fn make_tiny_png() -> Vec<u8> {
        let img = image::ImageBuffer::<image::Rgb<u8>, Vec<u8>>::from_pixel(
            2,
            2,
            image::Rgb([12, 34, 56]),
        );
        let mut out = Vec::new();
        img.write_to(&mut Cursor::new(&mut out), ImageFormat::Png)
            .expect("encode png");
        out
    }

    #[test]
    fn scrub_removes_secrets_and_user_paths() {
        let hub_token = "hub_secret_token_9876543210";
        let sample = format!(
            "token={hub_token}\n\
             .token=dotfile_secret_value\n\
             Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc\n\
             ghp_1234567890abcdefghij1234567890\n\
             sk-ant-api03-abcdefghijklmnopqrstuvwx\n\
             api_key=super_secret_api_key_123\n\
             password=my_secret_password\n\
             secret=very_secret_value_here\n\
             https://discord.com/api/webhooks/123456789/abcdef_token_xyz\n\
             C:\\Users\\Alice\\project\\app.log\n\
             /Users/bob/work/file.txt\n\
             /home/carol/.config/x\n"
        );
        let (clean, count) = scrub(&sample, hub_token);
        assert!(count > 0);
        for leaked in [
            hub_token,
            "dotfile_secret_value",
            "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
            "ghp_1234567890abcdefghij1234567890",
            "sk-ant-api03-abcdefghijklmnopqrstuvwx",
            "super_secret_api_key_123",
            "my_secret_password",
            "very_secret_value_here",
            "123456789/abcdef_token_xyz",
            "Alice",
            "bob",
            "carol",
        ] {
            assert!(!clean.contains(leaked), "leaked secret/path: {leaked}\n{clean}");
        }
    }

    #[test]
    fn attachment_rejects_forged_png_text() {
        let forged = json!([{
            "name": "shot.png",
            "dataBase64": STANDARD.encode(b"not a real png file"),
            "mime": "image/png",
        }]);
        assert!(parse_attachments(Some(&forged)).is_err());
    }

    #[test]
    fn attachment_rejects_oversized_and_too_many() {
        let tiny = STANDARD.encode(make_tiny_png());
        let too_many = json!([
            { "name": "1.png", "dataBase64": tiny },
            { "name": "2.png", "dataBase64": tiny },
            { "name": "3.png", "dataBase64": tiny },
            { "name": "4.png", "dataBase64": tiny },
        ]);
        assert!(parse_attachments(Some(&too_many)).is_err());

        let big_bytes = vec![0xAAu8; MAX_ATTACHMENT_BYTES + 128];
        let oversized = json!([{
            "name": "big.png",
            "dataBase64": STANDARD.encode(big_bytes),
        }]);
        assert!(parse_attachments(Some(&oversized)).is_err());
    }

    #[test]
    fn attachment_accepts_valid_png_and_rejects_bad_webp() {
        let png = make_tiny_png();
        let valid = json!([{
            "name": "ok.png",
            "dataBase64": STANDARD.encode(&png),
            "mime": "image/png",
        }]);
        let parsed = parse_attachments(Some(&valid)).expect("valid png");
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].zip_name, "attachments/attachment-1.png");

        let bad_webp = json!([{
            "name": "bad.webp",
            "dataBase64": STANDARD.encode(b"RIFF\x00\x00\x00\x00WEBPBAD!"),
            "mime": "image/webp",
        }]);
        assert!(parse_attachments(Some(&bad_webp)).is_err());
    }

    #[test]
    fn build_zip_contains_summary_and_log() {
        let png = make_tiny_png();
        let atts = vec![ValidatedAttachment {
            zip_name: "attachments/attachment-1.png".to_owned(),
            bytes: png,
        }];
        let summary = json!({ "version": "1.0.9", "ok": true });
        let zip_bytes = build_report_zip(&summary, "clean log line\n", &atts).expect("zip");
        assert!(zip_bytes.len() <= MAX_ZIP_BYTES);

        let mut archive = ZipArchive::new(Cursor::new(zip_bytes)).expect("open zip");
        let mut names = Vec::new();
        for i in 0..archive.len() {
            let opt = ZipReadOptions::default().enforce_header_consistency(true);
            let file = archive.by_index_with_options(i, opt).expect("entry");
            names.push(file.name().expect("name").into_owned());
        }
        assert!(names.contains(&"summary.json".to_owned()));
        assert!(names.contains(&"server.log.tail.txt".to_owned()));
        assert!(names.contains(&"attachments/attachment-1.png".to_owned()));
    }

    #[test]
    fn multipart_body_has_valid_framing() {
        let payload = json!({ "content": "diag", "allowed_mentions": { "parse": [] } });
        let zip_bytes = b"PK\x03\x04fakezip";
        let body = build_multipart_body("TESTBOUNDARY", &payload, zip_bytes);
        let text = String::from_utf8_lossy(&body);
        assert!(text.starts_with("--TESTBOUNDARY\r\n"));
        assert!(text.contains("name=\"payload_json\""));
        assert!(text.contains("\"allowed_mentions\":{\"parse\":[]}"));
        assert!(text.contains("name=\"files[0]\"; filename=\"hub-diagnostics.zip\""));
        assert!(text.contains("Content-Type: application/zip\r\n\r\n"));
        assert!(text.ends_with("--TESTBOUNDARY--\r\n"));
        assert!(body.windows(zip_bytes.len()).any(|w| w == zip_bytes));
    }

    #[test]
    fn validate_discord_webhook_rules() {
        assert!(
            validate_discord_webhook("https://discord.com/api/webhooks/12345/abcdef", false)
                .is_ok()
        );
        assert!(
            validate_discord_webhook("http://discord.com/api/webhooks/12345/abcdef", false)
                .is_err()
        );
        assert!(
            validate_discord_webhook("https://evil.example/api/webhooks/12345/abcdef", false)
                .is_err()
        );
        assert!(validate_discord_webhook("http://127.0.0.1:9999/hook", false).is_err());
        assert!(validate_discord_webhook("http://127.0.0.1:9999/hook", true).is_ok());
        assert!(validate_discord_webhook("http://localhost:8080/hook", true).is_ok());
    }
}
