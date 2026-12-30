use serde_json::{Value, json};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

const DEFAULT_API_BASE: &str = "https://api.telegram.org";

#[allow(dead_code)]
pub(crate) struct Notifier {
    token: String,
    chats: Vec<String>,
    proxy: Option<String>,
    api_base: String,
}

#[allow(dead_code)]
impl Notifier {
    pub(crate) fn from_env_file(path: Option<&Path>) -> Self {
        let env_path = path.map(PathBuf::from).or_else(default_env_path);
        let mut env = env_path
            .and_then(|p| fs::read_to_string(p).ok())
            .map(|content| parse_env(&content))
            .unwrap_or_default();

        let token = env.remove("TELEGRAM_BOT_TOKEN").unwrap_or_default();
        let chats = env
            .remove("ALLOWED_USER_IDS")
            .unwrap_or_default()
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit()))
            .map(str::to_string)
            .collect();
        let proxy = env.remove("TELEGRAM_PROXY").filter(|s| !s.is_empty());

        Self {
            token,
            chats,
            proxy,
            api_base: DEFAULT_API_BASE.to_string(),
        }
    }

    #[cfg(test)]
    fn with_base_url(mut self, base: String) -> Self {
        self.api_base = base.trim_end_matches('/').to_string();
        self
    }

    pub(crate) fn available(&self) -> bool {
        !self.token.is_empty() && !self.chats.is_empty()
    }

    pub(crate) async fn send(&self, text: &str, buttons: &[(&str, &str)]) -> Value {
        if !self.available() {
            return json!({"ok": false, "error": "telegram not configured"});
        }

        let mut builder = reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .redirect(reqwest::redirect::Policy::none());
        if let Some(proxy_url) = self.proxy.as_deref() {
            let Ok(proxy) = reqwest::Proxy::all(proxy_url) else {
                return json!({"ok": false});
            };
            builder = builder.proxy(proxy);
        }
        let Ok(client) = builder.build() else {
            return json!({"ok": false});
        };

        let url = format!(
            "{}/bot{}/sendMessage",
            self.api_base.trim_end_matches('/'),
            self.token
        );
        let mut results = Vec::with_capacity(self.chats.len());

        for chat_id in &self.chats {
            let mut payload = json!({
                "chat_id": chat_id,
                "text": text,
                "disable_web_page_preview": true,
            });
            if !buttons.is_empty() {
                let row: Vec<Value> = buttons
                    .iter()
                    .map(|(label, link)| json!({"text": label, "url": link}))
                    .collect();
                payload["reply_markup"] = json!({"inline_keyboard": [row]});
            }

            if post_send_message(&client, &url, &payload).await.is_ok() {
                results.push(true);
                continue;
            }

            // If Telegram refuses a URL button or the first send fails, resend as plain text once.
            let fallback_text = if buttons.is_empty() {
                text.to_string()
            } else {
                let links = buttons
                    .iter()
                    .map(|(label, link)| format!("{label}: {link}"))
                    .collect::<Vec<_>>()
                    .join("\n");
                format!("{text}\n\n{links}")
            };
            let fallback = json!({
                "chat_id": chat_id,
                "text": fallback_text,
                "disable_web_page_preview": true,
            });

            match post_send_message(&client, &url, &fallback).await {
                Ok(()) => results.push(true),
                Err(err) => {
                    results.push(false);
                    eprintln!("[notify] {err}");
                }
            }
        }

        json!({"ok": results.iter().any(|&ok| ok)})
    }
}

#[allow(dead_code)]
fn default_env_path() -> Option<PathBuf> {
    let home = if cfg!(windows) {
        std::env::var_os("USERPROFILE")
            .filter(|v| !v.is_empty())
            .or_else(|| std::env::var_os("HOME").filter(|v| !v.is_empty()))
    } else {
        std::env::var_os("HOME")
            .filter(|v| !v.is_empty())
            .or_else(|| std::env::var_os("USERPROFILE").filter(|v| !v.is_empty()))
    }?;
    Some(
        PathBuf::from(home)
            .join("ai-usage-dashboard")
            .join("telegram")
            .join(".env"),
    )
}

#[allow(dead_code)]
fn parse_env(content: &str) -> HashMap<String, String> {
    let mut env = HashMap::new();
    for line in content.lines() {
        let trimmed = line.trim_start();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let Some((raw_key, raw_val)) = trimmed.split_once('=') else {
            continue;
        };
        let key = raw_key.trim();
        if key.is_empty() || !key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
            continue;
        }
        let val = strip_matching_quotes(raw_val.trim());
        env.insert(key.to_string(), val.to_string());
    }
    env
}

#[allow(dead_code)]
fn strip_matching_quotes(s: &str) -> &str {
    if s.len() >= 2 {
        let bytes = s.as_bytes();
        let first = bytes[0];
        let last = bytes[bytes.len() - 1];
        if (first == b'"' && last == b'"') || (first == b'\'' && last == b'\'') {
            return &s[1..s.len() - 1];
        }
    }
    s
}

#[allow(dead_code)]
async fn post_send_message(
    client: &reqwest::Client,
    url: &str,
    payload: &Value,
) -> Result<(), String> {
    let resp = client
        .post(url)
        .json(payload)
        .send()
        .await
        .map_err(|e| e.without_url().to_string())?;
    let status_ok = resp.status().is_success();
    let body = resp
        .text()
        .await
        .map_err(|e| e.without_url().to_string())?;

    if !status_ok {
        if let Ok(parsed) = serde_json::from_str::<Value>(&body) {
            if let Some(desc) = parsed.get("description").and_then(Value::as_str) {
                return Err(desc.to_string());
            }
        }
        return Err(body.chars().take(120).collect());
    }

    match serde_json::from_str::<Value>(&body) {
        Ok(parsed) if parsed.get("ok").and_then(Value::as_bool) == Some(true) => Ok(()),
        Ok(parsed) => Err(parsed
            .get("description")
            .and_then(Value::as_str)
            .unwrap_or("telegram response not ok")
            .to_string()),
        Err(_) => Err(body.chars().take(120).collect()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{Json, Router, extract::State, http::StatusCode, routing::post};
    use std::sync::{Arc, Mutex};
    use tokio::net::TcpListener;

    async fn mock_ok(
        State(calls): State<Arc<Mutex<Vec<Value>>>>,
        Json(body): Json<Value>,
    ) -> (StatusCode, Json<Value>) {
        calls.lock().unwrap().push(body);
        (StatusCode::OK, Json(json!({"ok": true, "result": {}})))
    }

    async fn mock_reject_buttons(
        State(calls): State<Arc<Mutex<Vec<Value>>>>,
        Json(body): Json<Value>,
    ) -> (StatusCode, Json<Value>) {
        let has_buttons = body.get("reply_markup").is_some();
        calls.lock().unwrap().push(body);
        if has_buttons {
            (
                StatusCode::OK,
                Json(json!({
                    "ok": false,
                    "description": "Bad Request: inline keyboard button URL invalid"
                })),
            )
        } else {
            (StatusCode::OK, Json(json!({"ok": true, "result": {}})))
        }
    }

    fn write_env(dir: &tempfile::TempDir, content: &str) -> PathBuf {
        let path = dir.path().join(".env");
        fs::write(&path, content).unwrap();
        path
    }

    #[test]
    fn parses_env_quotes_comments_chats_and_proxy() {
        let dir = tempfile::tempdir().unwrap();
        let path = write_env(
            &dir,
            "\
# TELEGRAM_BOT_TOKEN=ignored
  # ALLOWED_USER_IDS=999

TELEGRAM_BOT_TOKEN = \"123456:abc_def\"
ALLOWED_USER_IDS = '111, not-a-number, , 222, -333, 444a, 555'
TELEGRAM_PROXY = \"http://127.0.0.1:8080\"
",
        );

        let n = Notifier::from_env_file(Some(&path));
        assert!(n.available());
        assert_eq!(n.token, "123456:abc_def");
        assert_eq!(n.chats, vec!["111", "222", "555"]);
        assert_eq!(n.proxy.as_deref(), Some("http://127.0.0.1:8080"));
        assert_eq!(n.api_base, "https://api.telegram.org");

        // Unmatched quotes are left intact and empty proxy becomes None.
        let path2 = write_env(
            &dir,
            "TELEGRAM_BOT_TOKEN=\"unmatched\nALLOWED_USER_IDS=42\nTELEGRAM_PROXY=\"\"\n",
        );
        let n2 = Notifier::from_env_file(Some(&path2));
        assert!(n2.available());
        assert_eq!(n2.token, "\"unmatched");
        assert_eq!(n2.chats, vec!["42"]);
        assert_eq!(n2.proxy, None);
    }

    #[tokio::test]
    async fn unavailable_notifier_returns_not_configured() {
        let dir = tempfile::tempdir().unwrap();
        let missing = dir.path().join("missing.env");
        let n = Notifier::from_env_file(Some(&missing));
        assert!(!n.available());
        assert_eq!(
            n.send("hello", &[]).await,
            json!({"ok": false, "error": "telegram not configured"})
        );

        let no_valid_chats = write_env(&dir, "TELEGRAM_BOT_TOKEN=abc\nALLOWED_USER_IDS=foo,bar\n");
        let n2 = Notifier::from_env_file(Some(&no_valid_chats));
        assert!(!n2.available());
        assert_eq!(
            n2.send("hello", &[("Open", "https://example.test")]).await,
            json!({"ok": false, "error": "telegram not configured"})
        );
    }

    #[tokio::test]
    async fn send_posts_inline_keyboard_buttons() {
        let calls: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
        let app = Router::new()
            .route("/bot123456:TESTTOKEN/sendMessage", post(mock_ok))
            .with_state(Arc::clone(&calls));
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let server = tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });

        let dir = tempfile::tempdir().unwrap();
        let path = write_env(
            &dir,
            "TELEGRAM_BOT_TOKEN=123456:TESTTOKEN\nALLOWED_USER_IDS=1001\n",
        );
        let n = Notifier::from_env_file(Some(&path)).with_base_url(base);
        let res = n
            .send(
                "Hello hub",
                &[
                    ("Open", "https://example.test/1"),
                    ("Docs", "https://example.test/2"),
                ],
            )
            .await;

        server.abort();
        assert_eq!(res, json!({"ok": true}));

        let recorded = calls.lock().unwrap();
        assert_eq!(recorded.len(), 1);
        assert_eq!(
            recorded[0],
            json!({
                "chat_id": "1001",
                "text": "Hello hub",
                "disable_web_page_preview": true,
                "reply_markup": {
                    "inline_keyboard": [[
                        {"text": "Open", "url": "https://example.test/1"},
                        {"text": "Docs", "url": "https://example.test/2"}
                    ]]
                }
            })
        );
    }

    #[tokio::test]
    async fn send_falls_back_to_plain_text_when_buttons_rejected() {
        let calls: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
        let app = Router::new()
            .route("/bot123456:TESTTOKEN/sendMessage", post(mock_reject_buttons))
            .with_state(Arc::clone(&calls));
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let server = tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });

        let dir = tempfile::tempdir().unwrap();
        let path = write_env(
            &dir,
            "TELEGRAM_BOT_TOKEN=123456:TESTTOKEN\nALLOWED_USER_IDS=2002\n",
        );
        let n = Notifier::from_env_file(Some(&path)).with_base_url(base);
        let res = n
            .send(
                "Alert",
                &[
                    ("Open", "https://example.test/1"),
                    ("Docs", "https://example.test/2"),
                ],
            )
            .await;

        server.abort();
        assert_eq!(res, json!({"ok": true}));

        let recorded = calls.lock().unwrap();
        assert_eq!(recorded.len(), 2);
        assert!(recorded[0].get("reply_markup").is_some());
        assert_eq!(
            recorded[1],
            json!({
                "chat_id": "2002",
                "text": "Alert\n\nOpen: https://example.test/1\nDocs: https://example.test/2",
                "disable_web_page_preview": true,
            })
        );
    }
}
