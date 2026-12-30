use super::{Hub, Json, State, StatusCode, V, json, sessions};
use axum::{
    extract::Query,
    http::HeaderMap,
    response::{Html, IntoResponse, Response},
};
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use regex::Regex;
use reqwest::{
    Client, Method, Url,
    header::{AUTHORIZATION, CONTENT_TYPE},
};
use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::{LazyLock, Mutex},
    time::Duration,
};
use subtle::ConstantTimeEq;

const OAUTH_AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const DEFAULT_OAUTH_TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const DEFAULT_GCAL_API_BASE: &str = "https://www.googleapis.com/calendar/v3";
const GCAL_SCOPE: &str = "https://www.googleapis.com/auth/calendar";

const PATH_SEGMENT_SET: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'~');

static LOCAL_ID_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)^(?:ev-|todo:)[a-f0-9]+$").expect("valid local id regex"));

struct GcalCache {
    events: Vec<V>,
    #[allow(dead_code)]
    at: i64,
    error: Option<String>,
    needs_reauth: bool,
}

static OAUTH_NONCE: LazyLock<Mutex<Option<String>>> = LazyLock::new(|| Mutex::new(None));
static GCAL_CACHE: LazyLock<Mutex<GcalCache>> = LazyLock::new(|| {
    Mutex::new(GcalCache {
        events: Vec::new(),
        at: 0,
        error: None,
        needs_reauth: false,
    })
});
static GCAL_SYNC_LOCK: LazyLock<tokio::sync::Mutex<()>> =
    LazyLock::new(|| tokio::sync::Mutex::new(()));

type Reply = (StatusCode, Json<V>);

#[derive(Clone)]
struct OAuthClient {
    client_id: String,
    client_secret: String,
}

fn client_path() -> Option<PathBuf> {
    super::secrets_dir()
        .ok()
        .map(|d| d.join("google-oauth-client.json"))
}

fn token_path() -> Option<PathBuf> {
    super::secrets_dir().ok().map(|d| d.join("gcal-token.json"))
}

fn oauth_token_url() -> String {
    std::env::var("HUB_GCAL_OAUTH_URL")
        .ok()
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DEFAULT_OAUTH_TOKEN_URL.to_owned())
}

fn gcal_api_base() -> String {
    std::env::var("HUB_GCAL_API_BASE")
        .ok()
        .map(|s| s.trim().trim_end_matches('/').to_owned())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DEFAULT_GCAL_API_BASE.to_owned())
}

fn redirect_uri(port: u16) -> String {
    format!("http://127.0.0.1:{port}/api/calendar/google/callback")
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

fn random_hex(num_bytes: usize) -> Result<String, String> {
    let mut bytes = vec![0u8; num_bytes];
    getrandom::fill(&mut bytes).map_err(|_| "난수 생성에 실패했습니다.".to_owned())?;
    Ok(crate::hex(&bytes))
}

fn load_client() -> Option<OAuthClient> {
    let doc = super::read_json(&client_path()?)?;
    let c = doc.get("installed").or_else(|| doc.get("web"))?;
    let client_id = c["client_id"].as_str().filter(|s| !s.is_empty())?.to_owned();
    let client_secret = c["client_secret"].as_str().unwrap_or("").to_owned();
    Some(OAuthClient {
        client_id,
        client_secret,
    })
}

fn load_token() -> Option<V> {
    super::read_json(&token_path()?).filter(|v| v.is_object())
}

fn save_token(tok: &V) -> Result<(), String> {
    let path = token_path().ok_or_else(|| "secrets 디렉터리를 확인할 수 없습니다.".to_owned())?;
    super::write_json_atomic(&path, tok)
        .map_err(|_| "토큰 파일 저장에 실패했습니다.".to_owned())
}

fn http_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| format!("HTTP 클라이언트 생성 실패: {e}"))
}

fn expires_at_ms(data: &V) -> i64 {
    let expires_in = data["expires_in"]
        .as_f64()
        .or_else(|| data["expires_in"].as_i64().map(|n| n as f64))
        .unwrap_or(0.0);
    super::now_ms().saturating_add((expires_in * 1000.0) as i64)
}

fn oauth_error_message(data: &V, status: u16) -> String {
    data["error_description"]
        .as_str()
        .filter(|s| !s.is_empty())
        .or_else(|| data["error"].as_str().filter(|s| !s.is_empty()))
        .map(str::to_owned)
        .unwrap_or_else(|| status.to_string())
}

pub(super) fn is_token_revoked(msg: &str, code: &str) -> bool {
    if code == "invalid_grant" {
        return true;
    }
    let lower = msg.to_ascii_lowercase();
    lower.contains("invalid_grant") || lower.contains("expired or revoked")
}

fn to_minutes(t: &str) -> Option<i32> {
    let (h, m) = t.split_once(':')?;
    let h = h.parse::<i32>().ok()?;
    let m = m.parse::<i32>().ok()?;
    if (0..=23).contains(&h) && (0..=59).contains(&m) {
        Some(h * 60 + m)
    } else {
        None
    }
}

fn fmt_hm(t: &str) -> String {
    if let Some((h, m)) = t.split_once(':') {
        let hh = format!("{:0>2}", h);
        let mm = format!("{:0>2}", m);
        format!("{hh}:{mm}")
    } else {
        t.to_owned()
    }
}

fn plus_minutes(date: &str, time: &str, delta_min: i32) -> (String, String) {
    let total = to_minutes(time).unwrap_or(-1) + delta_min;
    let end_date = if total >= 1440 {
        super::add_days(date, 1).unwrap_or_else(|| date.to_owned())
    } else {
        date.to_owned()
    };
    let rem = total.rem_euclid(1440);
    (end_date, format!("{:02}:{:02}", rem / 60, rem % 60))
}

pub(super) fn to_google(it: &V, tz: &str) -> V {
    let kind = it["kind"].as_str().unwrap_or("");
    let title = it["title"].as_str().unwrap_or("");
    let date = it["date"].as_str().unwrap_or("");
    let time = it["time"].as_str().filter(|s| !s.is_empty());
    let end_time = it["end"].as_str().filter(|s| !s.is_empty());
    let timed = kind == "event" && time.is_some();

    let summary = match kind {
        "task" => format!("☐ {title}"),
        "milestone" => format!("📌 {title}"),
        _ => title.to_owned(),
    };

    let mut desc_parts: Vec<String> = Vec::new();
    if let Some(note) = it["note"].as_str().filter(|s| !s.is_empty()) {
        desc_parts.push(note.to_owned());
    }
    if kind == "task" {
        let mut line = "todo.md 할 일".to_owned();
        if let Some(paper) = it["paper"].as_str().filter(|s| !s.is_empty()) {
            line.push_str(" · ");
            line.push_str(paper);
        }
        if let Some(tags) = it["tags"].as_array() {
            let tag_strs: Vec<&str> = tags.iter().filter_map(V::as_str).collect();
            if !tag_strs.is_empty() {
                line.push_str(" · #");
                line.push_str(&tag_strs.join(" #"));
            }
        }
        desc_parts.push(line);
    }
    if kind == "milestone" {
        desc_parts.push("todo.md 마일스톤".to_owned());
    }
    desc_parts.push("Agent CLI Hub 캘린더에서 동기화 — 수정은 허브에서 하세요".to_owned());
    let description = desc_parts.join("\n");

    let (start, end) = if timed {
        let t = time.unwrap_or("");
        let s_hm = fmt_hm(t);
        let valid_end = end_time
            .and_then(|e| Some((to_minutes(e)?, to_minutes(t)?)))
            .is_some_and(|(em, sm)| em > sm);
        let (e_date, e_hm) = if valid_end {
            (date.to_owned(), fmt_hm(end_time.unwrap_or("")))
        } else {
            plus_minutes(date, t, 60)
        };
        (
            json!({ "dateTime": format!("{date}T{s_hm}:00"), "timeZone": tz }),
            json!({ "dateTime": format!("{e_date}T{e_hm}:00"), "timeZone": tz }),
        )
    } else {
        let end_base = it["endDate"]
            .as_str()
            .filter(|s| !s.is_empty())
            .unwrap_or(date);
        let end_next = super::add_days(end_base, 1).unwrap_or_else(|| end_base.to_owned());
        (json!({ "date": date }), json!({ "date": end_next }))
    };

    let hash_input =
        serde_json::to_string(&json!([summary, description, start, end])).unwrap_or_default();
    let hub_hash = super::sha1_12(&hash_input);
    json!({
        "summary": summary,
        "description": description,
        "extendedProperties": {
            "private": {
                "hubId": it["id"].as_str().unwrap_or(""),
                "hubSource": "local",
                "hubHash": hub_hash,
            }
        },
        "start": start,
        "end": end,
    })
}

pub(super) fn cached_events() -> Vec<V> {
    GCAL_CACHE
        .lock()
        .map(|guard| guard.events.clone())
        .unwrap_or_default()
}

pub(super) fn status() -> V {
    let configured = load_client().is_some();
    let token = load_token();
    let connected = token
        .as_ref()
        .and_then(|t| t["refresh_token"].as_str())
        .is_some_and(|s| !s.is_empty());
    let account = token
        .as_ref()
        .and_then(|t| t.get("account"))
        .filter(|v| v.is_string())
        .cloned()
        .unwrap_or(V::Null);
    let calendar_id = token
        .as_ref()
        .and_then(|t| t.get("calendarId"))
        .filter(|v| v.is_string())
        .cloned()
        .unwrap_or(V::Null);
    let last_sync = token
        .as_ref()
        .and_then(|t| t.get("lastSync"))
        .filter(|v| v.is_string())
        .cloned()
        .unwrap_or(V::Null);
    let last_result = token
        .as_ref()
        .and_then(|t| t.get("lastResult"))
        .filter(|v| v.is_object())
        .cloned()
        .unwrap_or(V::Null);
    let (error, cache_reauth) = GCAL_CACHE
        .lock()
        .map(|guard| (guard.error.clone(), guard.needs_reauth))
        .unwrap_or((None, false));
    let needs_reauth =
        cache_reauth || error.as_deref().is_some_and(|e| is_token_revoked(e, ""));
    json!({
        "configured": configured,
        "connected": connected,
        "needsReauth": needs_reauth,
        "account": account,
        "calendarId": calendar_id,
        "lastSync": last_sync,
        "lastResult": last_result,
        "error": error,
        "hint": super::google_account(),
    })
}

async fn get_access_token(client: &Client) -> Result<String, (String, bool)> {
    let (mut tok_doc, oauth) = tokio::task::spawn_blocking(|| (load_token(), load_client()))
        .await
        .map_err(|_| ("토큰 정보를 읽지 못했습니다.".to_owned(), false))?;
    let Some(ref mut tok) = tok_doc else {
        return Err(("구글 계정이 연결되지 않았습니다".to_owned(), false));
    };
    let Some(refresh_token) = tok["refresh_token"]
        .as_str()
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
    else {
        return Err(("구글 계정이 연결되지 않았습니다".to_owned(), false));
    };
    let expires_at = tok["expires_at"]
        .as_f64()
        .or_else(|| tok["expires_at"].as_i64().map(|n| n as f64))
        .unwrap_or(0.0);
    if let Some(at) = tok["access_token"].as_str().filter(|s| !s.is_empty()) {
        if expires_at > (super::now_ms() + 60_000) as f64 {
            return Ok(at.to_owned());
        }
    }
    let Some(c) = oauth else {
        return Err(("google-oauth-client.json이 없습니다".to_owned(), false));
    };
    let body = encode_form(&[
        ("client_id", &c.client_id),
        ("client_secret", &c.client_secret),
        ("refresh_token", &refresh_token),
        ("grant_type", "refresh_token"),
    ]);
    let resp = client
        .post(oauth_token_url())
        .header(CONTENT_TYPE, "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await
        .map_err(|e| (format!("토큰 갱신 실패: {e}"), false))?;
    let status = resp.status();
    let data = resp.json::<V>().await.unwrap_or_else(|_| json!({}));
    if !status.is_success() {
        let code = data["error"].as_str().unwrap_or("");
        let msg = oauth_error_message(&data, status.as_u16());
        let revoked = is_token_revoked(&msg, code);
        if revoked {
            if let Ok(mut guard) = GCAL_CACHE.lock() {
                guard.needs_reauth = true;
            }
        }
        return Err((format!("토큰 갱신 실패: {msg}"), revoked));
    }
    let access_token = data["access_token"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| ("토큰 갱신 실패: access_token 누락".to_owned(), false))?
        .to_owned();
    tok["access_token"] = json!(access_token);
    tok["expires_at"] = json!(expires_at_ms(&data));
    let to_save = tok.clone();
    let _ = tokio::task::spawn_blocking(move || save_token(&to_save)).await;
    if let Ok(mut guard) = GCAL_CACHE.lock() {
        guard.needs_reauth = false;
    }
    Ok(access_token)
}

async fn gapi(
    client: &Client,
    method: Method,
    path_and_query: &str,
    body: Option<&V>,
) -> Result<V, (String, bool)> {
    let tok = get_access_token(client).await?;
    let url = format!("{}{path_and_query}", gcal_api_base());
    let mut req = client
        .request(method.clone(), url)
        .header(AUTHORIZATION, format!("Bearer {tok}"));
    if let Some(b) = body {
        req = req.json(b);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| (format!("Google 요청 실패: {e}"), false))?;
    let status = resp.status();
    if status == StatusCode::NO_CONTENT {
        return Ok(json!({}));
    }
    let data = resp.json::<V>().await.unwrap_or_else(|_| json!({}));
    if !status.is_success() {
        let p = path_and_query.split('?').next().unwrap_or(path_and_query);
        let msg = data["error"]["message"]
            .as_str()
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
            .unwrap_or_else(|| status.as_u16().to_string());
        let revoked = is_token_revoked(&msg, "");
        return Err((format!("Google {method} {p}: {msg}"), revoked));
    }
    Ok(data)
}

fn format_gcal_time(raw: &str, tz: &jiff::tz::TimeZone) -> Option<String> {
    let dt = chrono::DateTime::parse_from_rfc3339(raw).ok()?;
    let instant = jiff::Timestamp::from_second(dt.timestamp()).ok()?;
    let local = tz.to_datetime(instant);
    Some(format!("{:02}:{:02}", local.hour(), local.minute()))
}

fn is_hub_owned(id: &str, e: &V) -> bool {
    if e["extendedProperties"]["private"]["hubSource"].as_str() == Some("local") {
        return true;
    }
    if LOCAL_ID_RE.is_match(id) {
        return true;
    }
    id.starts_with("ms:")
        && e["summary"]
            .as_str()
            .is_some_and(|s| s.starts_with("📌 "))
        && e["description"]
            .as_str()
            .is_some_and(|d| d.contains("todo.md 마일스톤"))
}

async fn sync_google() -> V {
    let _sync_guard = GCAL_SYNC_LOCK.lock().await;
    match sync_google_inner().await {
        Ok(res) => res,
        Err((msg, reauth)) => {
            let needs_reauth = reauth || is_token_revoked(&msg, "");
            if let Ok(mut guard) = GCAL_CACHE.lock() {
                guard.error = Some(msg.clone());
                guard.needs_reauth = needs_reauth;
            }
            json!({ "ok": false, "error": msg, "needsReauth": needs_reauth })
        }
    }
}

async fn sync_google_inner() -> Result<V, (String, bool)> {
    let (tok_opt, tz_name) = tokio::task::spawn_blocking(|| (load_token(), super::time_zone()))
        .await
        .map_err(|_| ("토큰 정보를 읽지 못했습니다.".to_owned(), false))?;
    let Some(mut tok) = tok_opt else {
        return Ok(json!({ "ok": false, "error": "연결 안 됨" }));
    };
    if !tok["refresh_token"]
        .as_str()
        .is_some_and(|s| !s.is_empty())
    {
        return Ok(json!({ "ok": false, "error": "연결 안 됨" }));
    }
    let client = http_client().map_err(|e| (e, false))?;
    let calendar_id = match tok["calendarId"]
        .as_str()
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
    {
        Some(id) => id,
        None => {
            let created = gapi(
                &client,
                Method::POST,
                "/calendars",
                Some(&json!({
                    "summary": "Agent CLI Hub",
                    "description": "Agent CLI Hub의 할 일 마감·마일스톤·일정 (자동 동기화)",
                    "timeZone": tz_name,
                })),
            )
            .await?;
            let id = created["id"]
                .as_str()
                .filter(|s| !s.is_empty())
                .ok_or_else(|| ("Google 캘린더 ID를 받지 못했습니다.".to_owned(), false))?
                .to_owned();
            tok["calendarId"] = json!(id);
            let to_save = tok.clone();
            let _ = tokio::task::spawn_blocking(move || save_token(&to_save)).await;
            id
        }
    };
    let cid = encode_segment(&calendar_id);
    let today = chrono::Utc::now().format("%Y-%m-%d").to_string();
    let cutoff = super::add_days(&today, -30).unwrap_or_else(|| today.clone());
    let local_items = tokio::task::spawn_blocking(super::local_items)
        .await
        .map_err(|_| ("로컬 일정을 읽지 못했습니다.".to_owned(), false))?
        .map_err(|_| ("로컬 일정을 읽지 못했습니다.".to_owned(), false))?;
    let want: Vec<V> = local_items
        .into_iter()
        .filter(|x| {
            let is_done_task =
                x["kind"].as_str() == Some("task") && x["done"].as_bool() == Some(true);
            let date_key = x["endDate"]
                .as_str()
                .filter(|s| !s.is_empty())
                .or_else(|| x["date"].as_str())
                .unwrap_or("");
            !is_done_task && date_key >= cutoff.as_str()
        })
        .collect();

    let mut have: HashMap<String, V> = HashMap::new();
    let mut page_token = String::new();
    loop {
        let mut path = format!("/calendars/{cid}/events?maxResults=2500&showDeleted=false");
        if !page_token.is_empty() {
            path.push_str("&pageToken=");
            path.push_str(&encode_segment(&page_token));
        }
        let j = gapi(&client, Method::GET, &path, None).await?;
        if let Some(items) = j["items"].as_array() {
            for e in items {
                if let Some(id) = e["extendedProperties"]["private"]["hubId"]
                    .as_str()
                    .filter(|s| !s.is_empty())
                {
                    have.insert(id.to_owned(), e.clone());
                }
            }
        }
        page_token = j["nextPageToken"].as_str().unwrap_or("").to_owned();
        if page_token.is_empty() {
            break;
        }
    }

    let mut added = 0u64;
    let mut changed = 0u64;
    let mut removed = 0u64;
    for it in &want {
        let body = to_google(it, &tz_name);
        let id = it["id"].as_str().unwrap_or("");
        match have.remove(id) {
            None => {
                gapi(
                    &client,
                    Method::POST,
                    &format!("/calendars/{cid}/events"),
                    Some(&body),
                )
                .await?;
                added += 1;
            }
            Some(cur) => {
                let old_hash = cur["extendedProperties"]["private"]["hubHash"]
                    .as_str()
                    .unwrap_or("");
                let new_hash = body["extendedProperties"]["private"]["hubHash"]
                    .as_str()
                    .unwrap_or("");
                if old_hash != new_hash {
                    let cur_id = cur["id"].as_str().unwrap_or("");
                    gapi(
                        &client,
                        Method::PUT,
                        &format!("/calendars/{cid}/events/{}", encode_segment(cur_id)),
                        Some(&body),
                    )
                    .await?;
                    changed += 1;
                }
            }
        }
    }
    for (id, e) in have {
        if !is_hub_owned(&id, &e) {
            continue;
        }
        if let Some(eid) = e["id"].as_str().filter(|s| !s.is_empty()) {
            gapi(
                &client,
                Method::DELETE,
                &format!("/calendars/{cid}/events/{}", encode_segment(eid)),
                None,
            )
            .await?;
            removed += 1;
        }
    }

    let now_dt = chrono::Utc::now();
    let t_min = (now_dt - chrono::Duration::days(45))
        .to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    let t_max = (now_dt + chrono::Duration::days(200))
        .to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    let pj = gapi(
        &client,
        Method::GET,
        &format!(
            "/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=500&timeMin={}&timeMax={}",
            encode_segment(&t_min),
            encode_segment(&t_max)
        ),
        None,
    )
    .await?;
    let tz = jiff::tz::TimeZone::get(&tz_name).unwrap_or(jiff::tz::TimeZone::UTC);
    let mut primary_events = Vec::new();
    if let Some(items) = pj["items"].as_array() {
        for e in items {
            if e["status"].as_str() == Some("cancelled") {
                continue;
            }
            let s_dt = e["start"]["dateTime"].as_str().filter(|s| !s.is_empty());
            let s_d = e["start"]["date"].as_str().filter(|s| !s.is_empty());
            let s_raw = s_dt.or(s_d).unwrap_or("");
            let date = s_raw.get(..10).unwrap_or("");
            let time = s_dt.and_then(|raw| format_gcal_time(raw, &tz));
            let end_date = match (s_d, e["end"]["date"].as_str().filter(|s| !s.is_empty())) {
                (Some(_), Some(ed)) => super::add_days(ed, -1),
                _ => None,
            };
            let end = e["end"]["dateTime"]
                .as_str()
                .filter(|s| !s.is_empty())
                .and_then(|raw| format_gcal_time(raw, &tz));
            let title = e["summary"]
                .as_str()
                .filter(|s| !s.is_empty())
                .unwrap_or("(제목 없음)");
            let id = format!("g:{}", e["id"].as_str().unwrap_or(""));
            let mut row = json!({
                "kind": "gcal",
                "id": id,
                "title": title,
                "date": date,
                "time": time,
                "endDate": end_date,
                "end": end,
                "note": e["location"].as_str().unwrap_or(""),
            });
            if let Some(link) = e["htmlLink"].as_str().filter(|s| !s.is_empty()) {
                row["link"] = json!(link);
            }
            primary_events.push(row);
        }
    }
    let primary_count = primary_events.len();
    if let Ok(mut guard) = GCAL_CACHE.lock() {
        guard.events = primary_events;
        guard.at = super::now_ms();
        guard.error = None;
        guard.needs_reauth = false;
    }
    // Reload token in case access_token/expires_at was refreshed during sync
    let mut updated_tok = tokio::task::spawn_blocking(load_token)
        .await
        .ok()
        .flatten()
        .unwrap_or(tok);
    updated_tok["calendarId"] = json!(calendar_id);
    updated_tok["lastSync"] = json!(super::now_iso());
    updated_tok["lastResult"] = json!({
        "added": added,
        "changed": changed,
        "removed": removed,
    });
    let _ = tokio::task::spawn_blocking(move || save_token(&updated_tok)).await;

    Ok(json!({
        "ok": true,
        "added": added,
        "changed": changed,
        "removed": removed,
        "primary": primary_count,
    }))
}

pub(super) async fn auth_handler(State(hub): State<Hub>, headers: HeaderMap) -> Reply {
    if !sessions::local(&headers) {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "error": "허브 PC에서만 변경할 수 있습니다.", "ok": false })),
        );
    }
    let (client_opt, path_display, account) = tokio::task::spawn_blocking(|| {
        let p = client_path()
            .map(|d| d.to_string_lossy().into_owned())
            .unwrap_or_default();
        (load_client(), p, super::google_account())
    })
    .await
    .unwrap_or((None, String::new(), String::new()));
    let Some(c) = client_opt else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": format!("OAuth 클라이언트 파일이 없습니다: {path_display}") })),
        );
    };
    let nonce = match random_hex(16) {
        Ok(n) => n,
        Err(msg) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": msg })),
            );
        }
    };
    if let Ok(mut guard) = OAUTH_NONCE.lock() {
        *guard = Some(nonce.clone());
    }
    let redirect = redirect_uri(hub.port);
    let mut url = Url::parse(OAUTH_AUTH_URL).expect("static oauth url");
    {
        let mut qp = url.query_pairs_mut();
        qp.append_pair("client_id", &c.client_id);
        qp.append_pair("redirect_uri", &redirect);
        qp.append_pair("response_type", "code");
        qp.append_pair("scope", GCAL_SCOPE);
        qp.append_pair("access_type", "offline");
        qp.append_pair("prompt", "consent");
        qp.append_pair("state", &nonce);
        if !account.is_empty() {
            qp.append_pair("login_hint", &account);
        }
    }
    (StatusCode::OK, Json(json!({ "url": url.as_str() })))
}

pub(super) async fn callback_handler(
    State(hub): State<Hub>,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    let state = params.get("state").map(String::as_str).unwrap_or("");
    let state_valid = OAUTH_NONCE
        .lock()
        .ok()
        .and_then(|mut guard| {
            let expected = guard.as_deref()?;
            let ok = !state.is_empty() && bool::from(state.as_bytes().ct_eq(expected.as_bytes()));
            if ok {
                *guard = None;
            }
            Some(ok)
        })
        .unwrap_or(false);
    if !state_valid {
        return (
            StatusCode::BAD_REQUEST,
            Html(html_page(
                "잘못된 요청입니다 (연결을 대시보드에서 다시 시작하세요).",
            )),
        )
            .into_response();
    }
    if let Some(error) = params.get("error").filter(|s| !s.is_empty()) {
        let msg = format!("구글 연결이 취소되었습니다: {}", html_escape(error));
        return (StatusCode::BAD_REQUEST, Html(html_page(&msg))).into_response();
    }
    let Some(c) = tokio::task::spawn_blocking(load_client).await.ok().flatten() else {
        return (
            StatusCode::BAD_REQUEST,
            Html(html_page("google-oauth-client.json이 없습니다.")),
        )
            .into_response();
    };
    let client = match http_client() {
        Ok(cl) => cl,
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Html(html_page(&html_escape(&e))),
            )
                .into_response();
        }
    };
    let code = params.get("code").map(String::as_str).unwrap_or("");
    let redirect = redirect_uri(hub.port);
    let body = encode_form(&[
        ("code", code),
        ("client_id", &c.client_id),
        ("client_secret", &c.client_secret),
        ("redirect_uri", &redirect),
        ("grant_type", "authorization_code"),
    ]);
    let resp = match client
        .post(oauth_token_url())
        .header(CONTENT_TYPE, "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            let msg = format!("토큰을 받지 못했습니다: {}", html_escape(&e.to_string()));
            return (StatusCode::BAD_REQUEST, Html(html_page(&msg))).into_response();
        }
    };
    let status = resp.status();
    let data = resp.json::<V>().await.unwrap_or_else(|_| json!({}));
    let Some(refresh_token) = data["refresh_token"]
        .as_str()
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
    else {
        let msg = format!(
            "토큰을 받지 못했습니다: {}",
            html_escape(&oauth_error_message(&data, status.as_u16()))
        );
        return (StatusCode::BAD_REQUEST, Html(html_page(&msg))).into_response();
    };
    if !status.is_success() {
        let msg = format!(
            "토큰을 받지 못했습니다: {}",
            html_escape(&oauth_error_message(&data, status.as_u16()))
        );
        return (StatusCode::BAD_REQUEST, Html(html_page(&msg))).into_response();
    }
    let mut tok = json!({
        "refresh_token": refresh_token,
        "access_token": data["access_token"],
        "expires_at": expires_at_ms(&data),
        "connectedAt": super::now_iso(),
    });
    if let Ok(mut guard) = GCAL_CACHE.lock() {
        guard.needs_reauth = false;
        guard.error = None;
    }
    let tok_save = tok.clone();
    let _ = tokio::task::spawn_blocking(move || save_token(&tok_save)).await;

    let mut account = String::new();
    if let Ok(primary) = gapi(&client, Method::GET, "/calendars/primary", None).await {
        if let Some(id) = primary["id"].as_str().filter(|s| !s.is_empty()) {
            account = id.to_owned();
            tok["account"] = json!(id);
            let tok_save = tok.clone();
            let _ = tokio::task::spawn_blocking(move || save_token(&tok_save)).await;
        }
    }
    let s = sync_google().await;
    let detail = if s["ok"].as_bool() == Some(true) {
        format!("“Agent CLI Hub” 캘린더에 {}개 추가", s["added"].as_u64().unwrap_or(0))
    } else {
        format!(
            "동기화 오류: {}",
            html_escape(s["error"].as_str().unwrap_or(""))
        )
    };
    let msg = format!(
        "✔ 구글 캘린더 연결됨 ({})<br>{detail}",
        html_escape(&account)
    );
    (StatusCode::OK, Html(html_page(&msg))).into_response()
}

pub(super) async fn sync_handler(State(hub): State<Hub>, headers: HeaderMap) -> Reply {
    if !sessions::local(&headers) {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "error": "허브 PC에서만 변경할 수 있습니다.", "ok": false })),
        );
    }
    if !crate::instance::enabled(hub.port, "CCD_CALENDAR_WRITE") {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "error": "이 허브의 캘린더는 읽기 전용입니다." })),
        );
    }
    (StatusCode::OK, Json(sync_google().await))
}

pub(super) async fn disconnect_handler(State(hub): State<Hub>, headers: HeaderMap) -> Reply {
    if !sessions::local(&headers) {
        return (
            StatusCode::FORBIDDEN,
            Json(json!({ "error": "허브 PC에서만 변경할 수 있습니다.", "ok": false })),
        );
    }
    if !crate::instance::enabled(hub.port, "CCD_CALENDAR_WRITE") {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "error": "이 허브의 캘린더는 읽기 전용입니다." })),
        );
    }
    if let Ok(mut guard) = GCAL_CACHE.lock() {
        guard.events.clear();
        guard.at = 0;
        guard.error = None;
        guard.needs_reauth = false;
    }
    let _ = tokio::task::spawn_blocking(|| {
        if let Some(path) = token_path() {
            let _ = fs::remove_file(path);
        }
    })
    .await;
    (StatusCode::OK, Json(json!({ "ok": true })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha1_12_matches_node_digest() {
        let h = super::super::sha1_12("**공유 작업** #test @due(2027-01-10)");
        assert_eq!(h.len(), 12);
        assert!(h.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase()));
        assert_eq!(super::super::sha1_12("abc"), "a9993e364706");
    }

    #[test]
    fn is_token_revoked_detects_grant_and_expiry_messages() {
        assert!(is_token_revoked("anything", "invalid_grant"));
        assert!(is_token_revoked("Token has been expired or revoked.", ""));
        assert!(is_token_revoked("INVALID_GRANT", ""));
        assert!(!is_token_revoked("network timeout", "server_error"));
    }

    #[test]
    fn to_google_task_and_milestone() {
        let task = json!({
            "kind": "task",
            "id": "todo:abc123def456",
            "title": "Draft",
            "date": "2027-04-10",
            "paper": "AAMAS 2027",
            "tags": ["work", "urgent"],
            "note": "check table",
        });
        let g = to_google(&task, "Asia/Seoul");
        assert_eq!(g["summary"], "☐ Draft");
        assert_eq!(
            g["description"],
            "check table\ntodo.md 할 일 · AAMAS 2027 · #work #urgent\nAgent CLI Hub 캘린더에서 동기화 — 수정은 허브에서 하세요"
        );
        assert_eq!(g["start"], json!({ "date": "2027-04-10" }));
        assert_eq!(g["end"], json!({ "date": "2027-04-11" }));
        assert_eq!(g["extendedProperties"]["private"]["hubId"], "todo:abc123def456");
        assert_eq!(g["extendedProperties"]["private"]["hubSource"], "local");
        assert_eq!(
            g["extendedProperties"]["private"]["hubHash"]
                .as_str()
                .unwrap()
                .len(),
            12
        );

        let ms = json!({
            "kind": "milestone",
            "id": "ms:111222333444",
            "title": "AAMAS · Submit",
            "date": "2027-04-20",
        });
        let gm = to_google(&ms, "Asia/Seoul");
        assert_eq!(gm["summary"], "📌 AAMAS · Submit");
        assert!(gm["description"].as_str().unwrap().contains("todo.md 마일스톤"));
        assert_eq!(gm["start"], json!({ "date": "2027-04-20" }));
        assert_eq!(gm["end"], json!({ "date": "2027-04-21" }));
    }

    #[test]
    fn to_google_timed_default_explicit_and_multiday_allday() {
        let default_end = json!({
            "kind": "event",
            "id": "ev-1",
            "title": "Standup",
            "date": "2027-04-10",
            "time": "9:30",
        });
        let gd = to_google(&default_end, "Asia/Seoul");
        assert_eq!(
            gd["start"],
            json!({ "dateTime": "2027-04-10T09:30:00", "timeZone": "Asia/Seoul" })
        );
        assert_eq!(
            gd["end"],
            json!({ "dateTime": "2027-04-10T10:30:00", "timeZone": "Asia/Seoul" })
        );

        let midnight = json!({
            "kind": "event",
            "id": "ev-2",
            "title": "Late Sync",
            "date": "2027-04-10",
            "time": "23:30",
        });
        let gm = to_google(&midnight, "UTC");
        assert_eq!(
            gm["end"],
            json!({ "dateTime": "2027-04-11T00:30:00", "timeZone": "UTC" })
        );

        let explicit = json!({
            "kind": "event",
            "id": "ev-3",
            "title": "Review",
            "date": "2027-04-10",
            "time": "14:00",
            "end": "15:45",
        });
        let ge = to_google(&explicit, "Asia/Seoul");
        assert_eq!(
            ge["end"],
            json!({ "dateTime": "2027-04-10T15:45:00", "timeZone": "Asia/Seoul" })
        );

        let multiday = json!({
            "kind": "event",
            "id": "ev-4",
            "title": "Conference",
            "date": "2027-04-10",
            "endDate": "2027-04-12",
        });
        let gmd = to_google(&multiday, "Asia/Seoul");
        assert_eq!(gmd["start"], json!({ "date": "2027-04-10" }));
        assert_eq!(gmd["end"], json!({ "date": "2027-04-13" }));
    }
}
