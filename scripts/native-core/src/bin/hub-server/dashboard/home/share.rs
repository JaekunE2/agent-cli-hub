mod relay;
mod render;
mod store;

use super::{Hub, Json, StatusCode, V, json};
use axum::{
    Router,
    body::Bytes,
    extract::{Query, State},
    http::{HeaderValue, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use serde_json::Map;
use std::{
    collections::{HashMap, VecDeque},
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Arc, OnceLock},
    time::{Duration, Instant},
};

const STORE_PATH: &str = "data/session-shares.json";
const CONFIG_PATH: &str = "data/share-config.json";
const POLL_MS: u64 = 3000;
const MAX_MESSAGES: usize = 200;
const DIFF_STAT_MAX_BYTES: usize = 512 * 1024;
const DIFF_MAX_BYTES: usize = 2 * 1024 * 1024;
const DIFF_STAT_TIMEOUT_MS: u64 = 5000;
const DIFF_TIMEOUT_MS: u64 = 8000;

const FILENAME_ENCODE_SET: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.');

type Reply = (StatusCode, Json<V>);

struct ShareService {
    store: store::ShareStore,
    config_path: PathBuf,
    relay: relay::RelayManager,
}

static SERVICE: OnceLock<ShareService> = OnceLock::new();

fn service() -> &'static ShareService {
    SERVICE.get_or_init(|| {
        let store = store::ShareStore::new(PathBuf::from(STORE_PATH));
        let relay = relay::RelayManager::new(store.clone(), POLL_MS);
        ShareService {
            store,
            config_path: PathBuf::from(CONFIG_PATH),
            relay,
        }
    })
}

pub(crate) fn shutdown() {
    if let Some(svc) = SERVICE.get() {
        svc.relay.stop_all();
    }
}

pub(crate) fn router() -> Router<Hub> {
    Router::new()
        .route("/api/share/config", get(get_config).post(post_config))
        .route("/api/share/list", get(get_list))
        .route("/api/share/snapshot.html", get(get_snapshot_html))
        .route("/api/share/gist", post(post_gist).delete(delete_gist))
        .route("/api/share/gist/update", post(post_gist_update))
        .route("/api/share/relay/start", post(post_relay_start))
        .route("/api/share/relay/push", post(post_relay_push))
        .route("/api/share/relay/stop", post(post_relay_stop))
        .route("/api/share/relay/suggestions", get(get_relay_suggestions))
        .route(
            "/api/share/relay/suggestions/resolve",
            post(post_relay_suggestion_resolve),
        )
}

fn err_reply(status: StatusCode, msg: impl AsRef<str>) -> Reply {
    (status, Json(json!({ "ok": false, "error": msg.as_ref() })))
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

fn opt_string_field(map: &Map<String, V>, key: &str) -> Option<String> {
    let val = map.get(key)?;
    Some(match val {
        V::String(s) => s.clone(),
        V::Null => String::new(),
        V::Number(n) => n.to_string(),
        V::Bool(b) => b.to_string(),
        other => other.to_string(),
    })
}

fn is_truthy(v: &V) -> bool {
    match v {
        V::Null => false,
        V::Bool(b) => *b,
        V::Number(n) => n.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
        V::String(s) => !s.is_empty(),
        V::Array(_) | V::Object(_) => true,
    }
}

fn term_id_string(v: &V) -> String {
    match v {
        V::String(s) => s.clone(),
        V::Number(n) => n.to_string(),
        _ => String::new(),
    }
}

fn parse_ts_ms(v: &V) -> Option<i64> {
    if let Some(n) = v.as_i64() {
        return (n > 0).then_some(n);
    }
    if let Some(u) = v.as_u64() {
        return i64::try_from(u).ok().filter(|n| *n > 0);
    }
    if let Some(s) = v.as_str() {
        if let Ok(dt) = chrono::DateTime::parse_from_rfc3339(s) {
            let ms = dt.timestamp_millis();
            return (ms > 0).then_some(ms);
        }
        if let Ok(n) = s.parse::<i64>() {
            return (n > 0).then_some(n);
        }
    }
    None
}

fn normalize_message(mut msg: V) -> V {
    if let Some(obj) = msg.as_object_mut() {
        if let Some(ts_val) = obj.get("ts") {
            match parse_ts_ms(ts_val) {
                Some(ms) => {
                    obj.insert("ts".into(), json!(ms));
                }
                None => {
                    obj.remove("ts");
                }
            }
        }
    }
    msg
}

fn safe_snapshot_filename(title: &str) -> String {
    let mut out = String::new();
    let mut in_dash = false;
    for ch in title.chars() {
        let ok = ch.is_ascii_alphanumeric()
            || ('\u{AC00}'..='\u{D7A3}').contains(&ch)
            || matches!(ch, '.' | '_' | '-');
        if ok {
            out.push(ch);
            in_dash = false;
        } else if !in_dash {
            out.push('-');
            in_dash = true;
        }
        if out.chars().count() >= 60 {
            break;
        }
    }
    let trimmed: String = out.chars().take(60).collect();
    if trimmed.is_empty() {
        "session".to_string()
    } else {
        trimmed
    }
}

struct SessionInfo {
    term_id: String,
    session_id: String,
    cwd: String,
    agent: String,
    term_title: String,
}

async fn resolve_session_info(hub: &Hub, raw_key: &str) -> SessionInfo {
    let key = raw_key.trim();
    let mut term_id = String::new();
    let mut session_id = String::new();
    if let Some(rest) = key.strip_prefix("term:") {
        term_id = rest.to_string();
    } else if let Some(rest) = key.strip_prefix("recent:") {
        session_id = rest.to_string();
    } else if !key.is_empty() && key.bytes().all(|b| b.is_ascii_digit()) {
        term_id = key.to_string();
    } else {
        session_id = key.to_string();
    }

    let mut cwd = String::new();
    let mut agent = String::new();
    let mut term_title = String::new();

    if !term_id.is_empty() {
        if let Ok((terms, _)) = hub.host.display(&hub.auth.token).await {
            if let Some(term) = terms.iter().find(|t| term_id_string(&t["id"]) == term_id) {
                if session_id.is_empty() {
                    if let Some(sid) = term["sessionId"].as_str().filter(|s| !s.is_empty()) {
                        session_id = sid.to_string();
                    }
                }
                if let Some(c) = term["cwd"].as_str().filter(|s| !s.is_empty()) {
                    cwd = c.to_string();
                }
                if let Some(a) = term["agent"].as_str().filter(|s| !s.is_empty()) {
                    agent = a.to_string();
                }
                if let Some(t) = term["customTitle"]
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .or_else(|| term["title"].as_str().filter(|s| !s.is_empty()))
                {
                    term_title = t.to_string();
                }
            }
        }
    }

    SessionInfo {
        term_id,
        session_id,
        cwd,
        agent,
        term_title,
    }
}

fn read_transcript_tail(session_id: &str) -> (Vec<V>, String, String, String) {
    let Some(src) = crate::history::catalog::lookup(session_id) else {
        return (Vec::new(), String::new(), String::new(), String::new());
    };
    let agent = src.agent.to_string();
    let Some(mut reader) = crate::history::reader::Reader::open(&src) else {
        return (Vec::new(), String::new(), agent, String::new());
    };
    let mut info = crate::history::parse::Info::default();
    let mut ring: VecDeque<V> = VecDeque::with_capacity(MAX_MESSAGES);
    while let Some((_pos, _complete, item)) = reader.next(&mut info) {
        if let Some(msg) = item {
            if ring.len() == MAX_MESSAGES {
                ring.pop_front();
            }
            ring.push_back(normalize_message(msg));
        }
    }
    let cwd = info.cwd.clone();
    let title = crate::history::policy::read()
        .map(|policy| policy.title(session_id, &info))
        .filter(|s| !s.is_empty())
        .or_else(|| {
            if !info.title.is_empty() {
                Some(info.title.clone())
            } else {
                info.first
                    .lines()
                    .next()
                    .map(|l| l.chars().take(60).collect())
                    .filter(|s: &String| !s.is_empty())
            }
        })
        .unwrap_or_default();
    (ring.into_iter().collect(), cwd, agent, title)
}

fn run_git(cwd: &str, args: &[&str], timeout_ms: u64, max_bytes: usize) -> String {
    let mut cmd = Command::new("git");
    cmd.args(args)
        .current_dir(cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let Ok(mut child) = cmd.spawn() else {
        return String::new();
    };
    let Some(mut stdout) = child.stdout.take() else {
        let _ = child.kill();
        let _ = child.wait();
        return String::new();
    };
    let reader = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 8192];
        loop {
            match stdout.read(&mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let room = max_bytes.saturating_sub(buf.len());
                    if room == 0 {
                        break;
                    }
                    buf.extend_from_slice(&chunk[..n.min(room)]);
                }
            }
        }
        buf
    });
    let deadline = Instant::now() + Duration::from_millis(timeout_ms);
    let ok = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status.success(),
            Ok(None) if Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(20));
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                break false;
            }
        }
    };
    let bytes = reader.join().unwrap_or_default();
    if !ok {
        return String::new();
    }
    String::from_utf8_lossy(&bytes).trim().to_string()
}

pub(super) async fn collect_session_payload(
    hub: &Hub,
    session_key: &str,
    include_diff: bool,
    mask_paths: bool,
) -> V {
    let info = resolve_session_info(hub, session_key).await;
    let sid = info.session_id.clone();
    let cwd_hint = info.cwd.clone();
    let agent_hint = info.agent.clone();
    let term_title = info.term_title.clone();
    let hub_token = hub.auth.token.clone();

    tokio::task::spawn_blocking(move || {
        let (messages, tr_cwd, tr_agent, tr_title) = if !sid.is_empty() {
            read_transcript_tail(&sid)
        } else {
            (Vec::new(), String::new(), String::new(), String::new())
        };

        let cwd = if !cwd_hint.is_empty() {
            cwd_hint
        } else {
            tr_cwd
        };
        let agent = if !agent_hint.is_empty() {
            agent_hint
        } else {
            tr_agent
        };
        let title = if !tr_title.is_empty() {
            tr_title
        } else if !term_title.is_empty() {
            term_title
        } else {
            "공유된 세션".to_string()
        };

        let (diff_stat, diff) = if include_diff && !cwd.is_empty() && Path::new(&cwd).exists() {
            let st = run_git(&cwd, &["diff", "--stat"], DIFF_STAT_TIMEOUT_MS, DIFF_STAT_MAX_BYTES);
            let df = run_git(
                &cwd,
                &["diff", "--no-ext-diff", "--no-textconv", "--no-color"],
                DIFF_TIMEOUT_MS,
                DIFF_MAX_BYTES,
            );
            (st, df)
        } else {
            (String::new(), String::new())
        };

        let now = crate::usage::millis();
        let raw = json!({
            "title": title,
            "agent": agent,
            "messages": messages,
            "diffStat": diff_stat,
            "diff": diff,
            "createdAt": now,
            "updatedAt": now,
        });
        render::sanitize_payload(&raw, &[hub_token.as_str()], mask_paths)
    })
    .await
    .unwrap_or_else(|_| {
        let now = crate::usage::millis();
        json!({
            "version": 1,
            "title": "공유된 세션",
            "agent": "",
            "messageCount": 0,
            "createdAt": now,
            "updatedAt": now,
            "sanitized": true,
            "messages": [],
        })
    })
}

async fn get_config() -> Reply {
    let cfg = store::load_config(&service().config_path);
    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "relayUrl": cfg.relay_url,
            "hasSecret": !cfg.relay_secret.is_empty(),
        })),
    )
}

async fn post_config(body: Bytes) -> Reply {
    let map = parse_body(&body);
    let relay_url = opt_string_field(&map, "relayUrl");
    let relay_secret = opt_string_field(&map, "relaySecret");
    let res = tokio::task::spawn_blocking(move || {
        store::save_config(
            &service().config_path,
            relay_url.as_deref(),
            relay_secret.as_deref(),
        )
    })
    .await;
    match res {
        Ok(Ok(cfg)) => (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "relayUrl": cfg.relay_url,
                "hasSecret": !cfg.relay_secret.is_empty(),
            })),
        ),
        Ok(Err(e)) => err_reply(StatusCode::BAD_REQUEST, e),
        Err(e) => err_reply(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn get_list(Query(q): Query<HashMap<String, String>>) -> Reply {
    let sk = q.get("session").map(|s| s.trim()).unwrap_or("");
    let svc = service();
    let shares: Vec<V> = svc
        .store
        .list(sk)
        .into_iter()
        .map(|r| {
            if r["kind"] == "relay" {
                svc.relay.public_record(&r)
            } else {
                r
            }
        })
        .collect();
    (StatusCode::OK, Json(json!({ "ok": true, "shares": shares })))
}

async fn get_snapshot_html(
    State(hub): State<Hub>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let sk = q.get("session").map(|s| s.trim()).unwrap_or("");
    let include_diff = q.get("diff").is_some_and(|v| v == "1");
    let mask_paths = q.get("maskPaths").is_none_or(|v| v != "0");
    let payload = collect_session_payload(&hub, sk, include_diff, mask_paths).await;
    let html = render::render_share_html(&payload);
    let safe_name = safe_snapshot_filename(payload["title"].as_str().unwrap_or("session"));
    let encoded = utf8_percent_encode(&format!("{safe_name}.html"), FILENAME_ENCODE_SET).to_string();
    let disposition = format!("attachment; filename*=UTF-8''{encoded}");

    let mut resp = (StatusCode::OK, html).into_response();
    let headers = resp.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/html; charset=utf-8"),
    );
    if let Ok(val) = HeaderValue::from_str(&disposition) {
        headers.insert(header::CONTENT_DISPOSITION, val);
    }
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    resp
}

async fn post_gist(State(hub): State<Hub>, body: Bytes) -> Reply {
    let map = parse_body(&body);
    let sk = map
        .get("session")
        .and_then(V::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    let include_diff = map.get("includeDiff").is_some_and(is_truthy);
    let mask_paths = map.get("maskPaths").and_then(V::as_bool) != Some(false);
    let desc = map
        .get("desc")
        .and_then(V::as_str)
        .unwrap_or("")
        .to_string();
    let payload = collect_session_payload(&hub, &sk, include_diff, mask_paths).await;
    let res = tokio::task::spawn_blocking(move || {
        render::publish_gist(&service().store, &sk, &payload, &desc)
    })
    .await;
    match res {
        Ok(Ok(record)) => (StatusCode::OK, Json(json!({ "ok": true, "share": record }))),
        Ok(Err(e)) => err_reply(StatusCode::BAD_REQUEST, e),
        Err(e) => err_reply(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn post_gist_update(State(hub): State<Hub>, body: Bytes) -> Reply {
    let map = parse_body(&body);
    let share_id = map
        .get("id")
        .and_then(V::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    let Some(existing) = service().store.get(&share_id) else {
        return err_reply(StatusCode::NOT_FOUND, "공유 기록을 찾을 수 없습니다.");
    };
    let sk = existing["sessionKey"].as_str().unwrap_or("").to_string();
    let include_diff = map.get("includeDiff").is_some_and(is_truthy);
    let mask_paths = map.get("maskPaths").and_then(V::as_bool) != Some(false);
    let payload = collect_session_payload(&hub, &sk, include_diff, mask_paths).await;
    let res = tokio::task::spawn_blocking(move || {
        render::update_gist(&service().store, &share_id, &payload)
    })
    .await;
    match res {
        Ok(Ok(updated)) => (StatusCode::OK, Json(json!({ "ok": true, "share": updated }))),
        Ok(Err(e)) => err_reply(StatusCode::BAD_REQUEST, e),
        Err(e) => err_reply(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn delete_gist(Query(q): Query<HashMap<String, String>>) -> Reply {
    let share_id = q.get("id").map(|s| s.trim()).unwrap_or("").to_string();
    let res = tokio::task::spawn_blocking(move || render::delete_gist(&service().store, &share_id))
        .await;
    match res {
        Ok(Ok(out)) => (StatusCode::OK, Json(out)),
        Ok(Err(e)) => err_reply(StatusCode::BAD_REQUEST, e),
        Err(e) => err_reply(StatusCode::BAD_REQUEST, e.to_string()),
    }
}

async fn post_relay_start(State(hub): State<Hub>, body: Bytes) -> Reply {
    let map = parse_body(&body);
    let sk = map
        .get("session")
        .and_then(V::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    let cfg = store::load_config(&service().config_path);
    let relay_url = map
        .get("relayUrl")
        .and_then(V::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or(cfg.relay_url);
    if relay_url.is_empty() {
        return err_reply(StatusCode::BAD_REQUEST, "릴레이 Worker URL을 먼저 설정하세요.");
    }
    let relay_secret = map
        .get("relaySecret")
        .and_then(V::as_str)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or(cfg.relay_secret);
    let ttl_minutes = map
        .get("ttlMinutes")
        .and_then(|v| v.as_f64().or_else(|| v.as_str()?.parse::<f64>().ok()))
        .unwrap_or(60.0);
    let include_diff = map.get("includeDiff").is_some_and(is_truthy);
    let mask_paths = map.get("maskPaths").and_then(V::as_bool) != Some(false);

    let hub_clone = hub.clone();
    let sk_clone = sk.clone();
    let collector: relay::PayloadCollector = Arc::new(move || {
        let hub = hub_clone.clone();
        let sk = sk_clone.clone();
        Box::pin(async move {
            collect_session_payload(&hub, &sk, include_diff, mask_paths).await
        })
    });

    match service()
        .relay
        .start_live_relay(sk, relay_url, relay_secret, ttl_minutes, collector)
        .await
    {
        Ok(share) => (StatusCode::OK, Json(json!({ "ok": true, "share": share }))),
        Err(e) => err_reply(StatusCode::BAD_REQUEST, e),
    }
}

async fn post_relay_push(body: Bytes) -> Reply {
    let map = parse_body(&body);
    let share_id = map
        .get("id")
        .and_then(V::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    match service().relay.push_one(&share_id, true).await {
        Ok(mut out) => {
            if let Some(obj) = out.as_object_mut() {
                obj.insert("ok".into(), json!(true));
                (StatusCode::OK, Json(out))
            } else {
                (StatusCode::OK, Json(json!({ "ok": true, "result": out })))
            }
        }
        Err(e) => err_reply(StatusCode::BAD_REQUEST, e),
    }
}

async fn post_relay_stop(body: Bytes) -> Reply {
    let map = parse_body(&body);
    let share_id = map
        .get("id")
        .and_then(V::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    match service().relay.stop_live_relay(&share_id, true).await {
        Ok(out) => (StatusCode::OK, Json(out)),
        Err(e) => err_reply(StatusCode::BAD_REQUEST, e),
    }
}

async fn get_relay_suggestions(Query(q): Query<HashMap<String, String>>) -> Reply {
    let share_id = q.get("id").map(|s| s.trim()).unwrap_or("");
    match service().relay.fetch_suggestions(share_id).await {
        Ok(suggestions) => (
            StatusCode::OK,
            Json(json!({ "ok": true, "suggestions": suggestions })),
        ),
        Err(e) => err_reply(StatusCode::BAD_REQUEST, e),
    }
}

async fn post_relay_suggestion_resolve(State(hub): State<Hub>, body: Bytes) -> Reply {
    let map = parse_body(&body);
    let share_id = map
        .get("id")
        .and_then(V::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    let sug_id = map
        .get("suggestionId")
        .and_then(V::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    let action = map
        .get("action")
        .and_then(V::as_str)
        .unwrap_or("")
        .to_string();

    if !matches!(action.as_str(), "approve" | "dismiss") {
        return err_reply(StatusCode::BAD_REQUEST, "유효하지 않은 처리 동작입니다.");
    }
    let Some(rec) = service().store.get(&share_id) else {
        return err_reply(StatusCode::NOT_FOUND, "공유 기록을 찾을 수 없습니다.");
    };
    if rec["kind"] != "relay" {
        return err_reply(StatusCode::NOT_FOUND, "공유 기록을 찾을 수 없습니다.");
    }

    let mut sent = false;
    if action == "approve" {
        let info = resolve_session_info(&hub, rec["sessionKey"].as_str().unwrap_or("")).await;
        let text = map
            .get("text")
            .and_then(V::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let author: String = map
            .get("author")
            .and_then(V::as_str)
            .filter(|s| !s.is_empty())
            .unwrap_or("뷰어")
            .chars()
            .take(40)
            .collect();
        if info.term_id.is_empty() || text.is_empty() {
            return err_reply(StatusCode::BAD_REQUEST, "활성 터미널 또는 제안 내용이 없습니다.");
        }
        if !hub.host.chat {
            return err_reply(
                StatusCode::SERVICE_UNAVAILABLE,
                "세션 입력 전달 기능을 사용할 수 없습니다.",
            );
        }
        let prompt = format!("[공유 뷰어 제안 · {author}]\n{text}");
        let url = format!("http://127.0.0.1:{}/chat-input", hub.host.port);
        let resp = hub
            .host
            .client
            .post(url)
            .header("x-token", &hub.auth.token)
            .json(&json!({
                "op": "send",
                "request": {
                    "id": info.term_id,
                    "text": prompt,
                    "submit": true,
                    "queueIfBusy": true,
                    "_queueId": format!("share-sug-{sug_id}"),
                }
            }))
            .send()
            .await;
        let ok = match resp {
            Ok(r) if r.status().is_success() => r
                .json::<V>()
                .await
                .is_ok_and(|v| v["ok"] == true),
            _ => false,
        };
        if !ok {
            return err_reply(
                StatusCode::CONFLICT,
                "대상 터미널이 종료되었거나 입력을 받을 수 없습니다.",
            );
        }
        sent = true;
    }

    if let Err(e) = service().relay.dismiss_suggestion(&share_id, &sug_id).await {
        return err_reply(StatusCode::BAD_REQUEST, e);
    }

    (
        StatusCode::OK,
        Json(json!({ "ok": true, "action": action, "sent": sent })),
    )
}
