use super::{Hub, Json, State, StatusCode, V, json, sessions};
use axum::{body::Bytes, http::HeaderMap};
use chrono::{FixedOffset, NaiveDate, NaiveDateTime, NaiveTime};
use regex::Regex;
use reqwest::Client;
use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::{LazyLock, Mutex},
    time::Duration,
};

struct MsCache {
    events: Vec<V>,
    #[allow(dead_code)]
    at: i64,
    error: Option<String>,
}

static MS_CACHE: LazyLock<Mutex<MsCache>> = LazyLock::new(|| {
    Mutex::new(MsCache {
        events: Vec::new(),
        at: 0,
        error: None,
    })
});

static MS_SYNC_LOCK: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(|| tokio::sync::Mutex::new(()));

static FOLD_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\r?\n[ \t]").expect("valid ICS fold regex"));
static VEVENT_BEGIN_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)BEGIN:VEVENT\r?\n").expect("valid VEVENT begin regex"));
static VEVENT_END_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)END:VEVENT").expect("valid VEVENT end regex"));

type Reply = (StatusCode, Json<V>);

fn ms_file() -> Option<PathBuf> {
    super::secrets_dir().ok().map(|d| d.join("ms-calendar.json"))
}

fn load_state() -> Option<V> {
    let from_file = ms_file().and_then(|p| super::read_json(&p));
    if from_file.is_some() {
        return from_file;
    }
    let (url, label) = super::ms_config();
    url.map(|u| json!({ "url": u, "label": label }))
}

fn require_local_writable(headers: &HeaderMap, port: u16) -> Result<(), Reply> {
    if !sessions::local(headers) {
        return Err((
            StatusCode::FORBIDDEN,
            Json(json!({ "error": "허브 PC에서만 변경할 수 있습니다.", "ok": false })),
        ));
    }
    if !crate::instance::enabled(port, "CCD_CALENDAR_WRITE") {
        return Err((
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "error": "이 허브의 캘린더는 읽기 전용입니다." })),
        ));
    }
    Ok(())
}

fn parse_body(bytes: &Bytes) -> V {
    if bytes.is_empty() {
        return json!({});
    }
    serde_json::from_slice::<V>(bytes).unwrap_or_else(|_| json!({}))
}

pub(super) fn unescape_ics(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars();
    while let Some(ch) = chars.next() {
        if ch == '\\' {
            match chars.next() {
                Some('n') | Some('N') => out.push('\n'),
                Some(',') => out.push(','),
                Some(';') => out.push(';'),
                Some('\\') => out.push('\\'),
                Some(other) => {
                    out.push('\\');
                    out.push(other);
                }
                None => out.push('\\'),
            }
        } else {
            out.push(ch);
        }
    }
    out.trim().to_owned()
}

fn parse_digits(s: &str) -> Option<u32> {
    if !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    s.parse::<u32>().ok()
}

fn split_ics_datetime(val: &str) -> Option<(NaiveDate, Option<NaiveTime>, bool)> {
    let trimmed = val.trim();
    if !trimmed.is_ascii() {
        return None;
    }
    if trimmed.len() == 8 {
        let y = parse_digits(&trimmed[0..4])? as i32;
        let m = parse_digits(&trimmed[4..6])?;
        let d = parse_digits(&trimmed[6..8])?;
        let date = NaiveDate::from_ymd_opt(y, m, d)?;
        return Some((date, None, false));
    }
    let (body, is_utc) = if let Some(rest) = trimmed.strip_suffix('Z') {
        (rest, true)
    } else {
        (trimmed, false)
    };
    if body.len() != 15 || body.as_bytes()[8] != b'T' {
        return None;
    }
    let y = parse_digits(&body[0..4])? as i32;
    let m = parse_digits(&body[4..6])?;
    let d = parse_digits(&body[6..8])?;
    let hh = parse_digits(&body[9..11])?;
    let mm = parse_digits(&body[11..13])?;
    let ss = parse_digits(&body[13..15])?;
    let date = NaiveDate::from_ymd_opt(y, m, d)?;
    let time = NaiveTime::from_hms_opt(hh, mm, ss)?;
    Some((date, Some(time), is_utc))
}

pub(super) fn parse_ics_date(val: &str, tz_offset_secs: i32) -> Option<(String, Option<String>)> {
    let (date, time_opt, is_utc) = split_ics_datetime(val)?;
    let Some(time) = time_opt else {
        return Some((date.format("%Y-%m-%d").to_string(), None));
    };
    if is_utc {
        let offset = FixedOffset::east_opt(tz_offset_secs)?;
        let dt = NaiveDateTime::new(date, time).and_utc().with_timezone(&offset);
        return Some((
            dt.format("%Y-%m-%d").to_string(),
            Some(dt.format("%H:%M").to_string()),
        ));
    }
    Some((
        date.format("%Y-%m-%d").to_string(),
        Some(time.format("%H:%M").to_string()),
    ))
}

fn parse_ics_date_in_tz(val: &str, tz: &jiff::tz::TimeZone) -> Option<(String, Option<String>)> {
    let (date, time_opt, is_utc) = split_ics_datetime(val)?;
    if !is_utc {
        return parse_ics_date(val, 0);
    }
    let time = time_opt?;
    let secs = NaiveDateTime::new(date, time).and_utc().timestamp();
    let instant = jiff::Timestamp::from_second(secs).ok()?;
    let local = tz.to_datetime(instant);
    Some((
        format!("{:04}-{:02}-{:02}", local.year(), local.month(), local.day()),
        Some(format!("{:02}:{:02}", local.hour(), local.minute())),
    ))
}

fn parse_ics_with<F>(text: &str, mut parse_dt: F) -> Vec<V>
where
    F: FnMut(&str) -> Option<(String, Option<String>)>,
{
    let unfolded = FOLD_RE.replace_all(text, "");
    let mut out = Vec::new();
    for blk in VEVENT_BEGIN_RE.split(unfolded.as_ref()).skip(1) {
        let body = VEVENT_END_RE.split(blk).next().unwrap_or("");
        let mut props: HashMap<String, String> = HashMap::new();
        for line in body.split('\n') {
            let line = line.strip_suffix('\r').unwrap_or(line);
            let Some((key_part, val)) = line.split_once(':') else {
                continue;
            };
            let name = key_part.split(';').next().unwrap_or("").to_ascii_uppercase();
            if !name.is_empty() {
                props.insert(name, val.to_owned());
            }
        }
        if props
            .get("STATUS")
            .is_some_and(|s| s.trim().eq_ignore_ascii_case("CANCELLED"))
        {
            continue;
        }
        let Some((st_date, st_time)) = props.get("DTSTART").and_then(|v| parse_dt(v)) else {
            continue;
        };
        let end = props
            .get("DTEND")
            .and_then(|v| parse_dt(v))
            .and_then(|(en_date, en_time)| if en_date == st_date { en_time } else { None });
        let raw_summary = props.get("SUMMARY").map(String::as_str).unwrap_or("");
        let uid = props
            .get("UID")
            .map(|u| unescape_ics(u))
            .filter(|u| !u.is_empty())
            .unwrap_or_else(|| super::sha1_12(&format!("{st_date}{raw_summary}")));
        let id = format!(
            "ms:{}",
            super::sha1_12(&format!("{}|{}|{}", uid, st_date, st_time.as_deref().unwrap_or("")))
        );
        let title_raw = unescape_ics(raw_summary);
        let title = if title_raw.is_empty() {
            "(제목 없음)".to_owned()
        } else {
            title_raw
        };
        let note = props
            .get("LOCATION")
            .map(|l| unescape_ics(l))
            .unwrap_or_default();
        out.push(json!({
            "kind": "mscal",
            "id": id,
            "title": title,
            "date": st_date,
            "time": st_time,
            "end": end,
            "note": note,
        }));
    }
    out
}

pub(super) fn parse_ics(text: &str) -> Vec<V> {
    let tz_name = super::time_zone();
    let tz = jiff::tz::TimeZone::get(&tz_name).unwrap_or(jiff::tz::TimeZone::UTC);
    parse_ics_with(text, |v| parse_ics_date_in_tz(v, &tz))
}

pub(super) fn cached_events() -> Vec<V> {
    MS_CACHE
        .lock()
        .map(|guard| guard.events.clone())
        .unwrap_or_default()
}

pub(super) fn status() -> V {
    let st = load_state();
    let connected = st
        .as_ref()
        .and_then(|s| s["url"].as_str())
        .is_some_and(|u| !u.is_empty());
    let label = st
        .as_ref()
        .and_then(|s| s["label"].as_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("Teams")
        .to_owned();
    let last_sync = st
        .as_ref()
        .and_then(|s| s.get("lastSync"))
        .filter(|v| v.is_string())
        .cloned()
        .unwrap_or(V::Null);
    let (count, error) = MS_CACHE
        .lock()
        .map(|guard| (guard.events.len(), guard.error.clone()))
        .unwrap_or((0, None));
    json!({
        "connected": connected,
        "label": label,
        "lastSync": last_sync,
        "count": count,
        "error": error,
    })
}

fn set_error(msg: String) -> V {
    if let Ok(mut guard) = MS_CACHE.lock() {
        guard.error = Some(msg.clone());
    }
    json!({ "ok": false, "error": msg })
}

async fn sync_ms() -> V {
    let _sync_guard = MS_SYNC_LOCK.lock().await;
    let state = tokio::task::spawn_blocking(load_state)
        .await
        .ok()
        .flatten();
    let Some(mut st) = state else {
        return json!({ "ok": false, "error": "Teams(ICS) 캘린더가 연결되지 않았습니다" });
    };
    let Some(url) = st["url"].as_str().filter(|u| !u.is_empty()).map(str::to_owned) else {
        return json!({ "ok": false, "error": "Teams(ICS) 캘린더가 연결되지 않았습니다" });
    };
    let client = match Client::builder().timeout(Duration::from_secs(15)).build() {
        Ok(c) => c,
        Err(e) => return set_error(format!("HTTP 클라이언트 생성 실패: {e}")),
    };
    let resp = match client.get(&url).send().await {
        Ok(r) => r,
        Err(e) => return set_error(format!("ICS 조회 실패: {e}")),
    };
    if !resp.status().is_success() {
        return set_error(format!("ICS 조회 실패 (HTTP {})", resp.status().as_u16()));
    }
    let text = match resp.text().await {
        Ok(t) => t,
        Err(e) => return set_error(format!("ICS 응답 읽기 실패: {e}")),
    };
    if !text.to_ascii_uppercase().contains("BEGIN:VCALENDAR") {
        return set_error("올바른 ICS 캘린더 응답이 아닙니다".to_owned());
    }
    let events = match tokio::task::spawn_blocking(move || parse_ics(&text)).await {
        Ok(ev) => ev,
        Err(_) => return set_error("ICS 파싱 실패".to_owned()),
    };
    let count = events.len();
    if let Ok(mut guard) = MS_CACHE.lock() {
        guard.events = events;
        guard.at = super::now_ms();
        guard.error = None;
    }
    st["lastSync"] = json!(super::now_iso());
    let _ = tokio::task::spawn_blocking(move || {
        if let Some(file) = ms_file() {
            let _ = super::write_json_atomic(&file, &st);
        }
    })
    .await;
    json!({ "ok": true, "count": count })
}

fn is_valid_http_url(u: &str) -> bool {
    let lower = u.to_ascii_lowercase();
    if !(lower.starts_with("http://") || lower.starts_with("https://")) {
        return false;
    }
    let rest = u.split_once("://").map(|(_, r)| r).unwrap_or("");
    !rest.is_empty() && reqwest::Url::parse(u).is_ok()
}

pub(super) async fn connect_handler(
    State(hub): State<Hub>,
    headers: HeaderMap,
    body: Bytes,
) -> Reply {
    if let Err(reply) = require_local_writable(&headers, hub.port) {
        return reply;
    }
    let parsed = parse_body(&body);
    let url = parsed["url"].as_str().unwrap_or("").trim().to_owned();
    if !is_valid_http_url(&url) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "올바른 ICS URL(https://...)을 입력하세요" })),
        );
    }
    let label = parsed["label"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Teams")
        .to_owned();
    let doc = json!({ "url": url, "label": label });
    let saved = tokio::task::spawn_blocking(move || -> super::Result<()> {
        let file = ms_file().ok_or(super::IO)?;
        super::write_json_atomic(&file, &doc)
    })
    .await;
    if !matches!(saved, Ok(Ok(()))) {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "error": "설정을 저장하지 못했습니다.", "ok": false })),
        );
    }
    (StatusCode::OK, Json(sync_ms().await))
}

pub(super) async fn sync_handler(State(hub): State<Hub>, headers: HeaderMap) -> Reply {
    if let Err(reply) = require_local_writable(&headers, hub.port) {
        return reply;
    }
    (StatusCode::OK, Json(sync_ms().await))
}

pub(super) async fn disconnect_handler(State(hub): State<Hub>, headers: HeaderMap) -> Reply {
    if let Err(reply) = require_local_writable(&headers, hub.port) {
        return reply;
    }
    if let Ok(mut guard) = MS_CACHE.lock() {
        guard.events.clear();
        guard.at = 0;
        guard.error = None;
    }
    let _ = tokio::task::spawn_blocking(|| {
        if let Some(file) = ms_file() {
            let _ = fs::remove_file(file);
        }
    })
    .await;
    (StatusCode::OK, Json(json!({ "ok": true })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unescape_ics_handles_escapes_and_literal_backslash() {
        assert_eq!(unescape_ics(r"Hello\nWorld\NLine"), "Hello\nWorld\nLine");
        assert_eq!(unescape_ics(r"One\, Two\; Three\\Four"), "One, Two; Three\\Four");
        assert_eq!(unescape_ics(r"  spaced\n  "), "spaced");
        assert_eq!(unescape_ics(r"literal \\n keep"), "literal \\n keep");
    }

    #[test]
    fn parse_ics_date_all_day_floating_and_utc_offset() {
        assert_eq!(
            parse_ics_date("20270315", 9 * 3600),
            Some(("2027-03-15".to_owned(), None))
        );
        assert_eq!(
            parse_ics_date("20270315T093000", 9 * 3600),
            Some(("2027-03-15".to_owned(), Some("09:30".to_owned())))
        );
        assert_eq!(
            parse_ics_date("20270315T163000Z", 9 * 3600),
            Some(("2027-03-16".to_owned(), Some("01:30".to_owned())))
        );
        assert_eq!(parse_ics_date("not-a-date", 0), None);
        assert_eq!(parse_ics_date("20270230", 0), None);
    }

    #[test]
    fn parse_ics_unfolds_skips_cancelled_and_hashes_ids() {
        let ics = concat!(
            "BEGIN:VCALENDAR\r\n",
            "VERSION:2.0\r\n",
            "BEGIN:VEVENT\r\n",
            "UID:evt-1@teams\r\n",
            "DTSTART:20270501T150000Z\r\n",
            "DTEND:20270501T160000Z\r\n",
            "SUMMARY:Long Folded\r\n",
            "  Title\\, Part 2\r\n",
            "LOCATION:Room A\\; Floor 3\\nBuilding 1\r\n",
            "END:VEVENT\r\n",
            "BEGIN:VEVENT\r\n",
            "UID:evt-allday@teams\r\n",
            "DTSTART;VALUE=DATE:20270503\r\n",
            "DTEND;VALUE=DATE:20270504\r\n",
            "SUMMARY:All Day Offsite\r\n",
            "END:VEVENT\r\n",
            "BEGIN:VEVENT\r\n",
            "UID:evt-cancelled@teams\r\n",
            "DTSTART:20270505T090000\r\n",
            "STATUS:CANCELLED\r\n",
            "SUMMARY:Should Skip\r\n",
            "END:VEVENT\r\n",
            "END:VCALENDAR\r\n",
        );
        let events = parse_ics_with(ics, |v| parse_ics_date(v, 9 * 3600));
        assert_eq!(events.len(), 2);

        let e0 = &events[0];
        let expected_id = format!("ms:{}", super::super::sha1_12("evt-1@teams|2027-05-02|00:00"));
        assert_eq!(e0["kind"], "mscal");
        assert_eq!(e0["id"], expected_id);
        assert_eq!(e0["title"], "Long Folded Title, Part 2");
        assert_eq!(e0["date"], "2027-05-02");
        assert_eq!(e0["time"], "00:00");
        assert_eq!(e0["end"], "01:00");
        assert_eq!(e0["note"], "Room A; Floor 3\nBuilding 1");

        let e1 = &events[1];
        let expected_id_1 = format!("ms:{}", super::super::sha1_12("evt-allday@teams|2027-05-03|"));
        assert_eq!(e1["id"], expected_id_1);
        assert_eq!(e1["title"], "All Day Offsite");
        assert_eq!(e1["date"], "2027-05-03");
        assert!(e1["time"].is_null());
        assert!(e1["end"].is_null());
    }

    #[test]
    fn http_url_validation() {
        assert!(is_valid_http_url("https://outlook.office365.com/owa/cal.ics"));
        assert!(is_valid_http_url("HTTP://127.0.0.1:8080/test.ics"));
        assert!(!is_valid_http_url("file:///etc/passwd"));
        assert!(!is_valid_http_url("ftp://example.com/cal.ics"));
        assert!(!is_valid_http_url("https://"));
        assert!(!is_valid_http_url(""));
    }
}
