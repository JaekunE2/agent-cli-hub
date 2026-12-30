use super::{Hub, Json, StatusCode, V, json, policy, sessions};
use axum::{
    Router,
    body::Bytes,
    http::HeaderMap,
    routing::{get, post},
};
use reqwest::{Client, Url, redirect::Policy};
use serde::Serialize;
use serde_json::Map;
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    path::PathBuf,
    sync::{LazyLock, Mutex},
    time::Duration,
};

const STORE_PATH: &str = "data/webhooks.json";
const CHANNELS: [&str; 5] = ["slack", "dooray", "discord", "telegram", "generic"];
const ERR_CONFLICT: &str = "웹훅 설정이 변경되었습니다.";
const ERR_SAVE: &str = "저장하지 못했습니다. 채널 주소와 필수 입력을 확인하세요.";
const ERR_NO_ACTIVE: &str = "활성화된 웹훅 채널이 없습니다.";
const ERR_CHANNEL: &str = "저장된 테스트 채널을 선택하세요.";
const ERR_LOCAL: &str = "허브 PC에서만 변경할 수 있습니다.";

type Reply = (StatusCode, Json<V>);

#[derive(Clone, Debug, PartialEq, Serialize)]
struct TestResult {
    ok: bool,
    status: u16,
    at: i64,
}

#[derive(Clone, Debug)]
struct Sink {
    name: &'static str,
    url: Url,
}

impl Sink {
    fn payload(
        &self,
        message: &str,
        target: &str,
        base_url: Option<&str>,
        chat_id: Option<&V>,
        timestamp: &str,
    ) -> V {
        let link = build_link(base_url, target);
        let text = match link.as_deref() {
            Some(href) => format!("Agent CLI Hub · {message}\n{href}"),
            None => format!("Agent CLI Hub · {message}"),
        };
        match self.name {
            "slack" => json!({ "text": text }),
            "dooray" => json!({ "text": text, "botName": "Agent CLI Hub" }),
            "discord" => json!({ "content": text, "allowed_mentions": { "parse": [] } }),
            "telegram" => json!({
                "text": text,
                "chat_id": chat_id.cloned().unwrap_or(V::Null),
                "link_preview_options": { "is_disabled": true },
            }),
            _ => json!({
                "text": text,
                "event": message,
                "target": target,
                "link": link.unwrap_or_default(),
                "timestamp": timestamp,
            }),
        }
    }
}

struct StateData {
    settings: Map<String, V>,
    sinks: Vec<Sink>,
    base_url: Option<String>,
    revision: String,
    tests: BTreeMap<String, TestResult>,
    store_path: Option<PathBuf>,
}

struct Service {
    state: Mutex<StateData>,
    client: Option<Client>,
}

static SERVICE: LazyLock<Service> = LazyLock::new(|| Service::open(Some(PathBuf::from(STORE_PATH))));

fn new_revision() -> String {
    crate::schedule_write::new_uuid().unwrap_or_else(|_| crate::usage::millis().to_string())
}

fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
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

fn has_telegram_chat(settings: &Map<String, V>) -> bool {
    match settings.get("telegramChatId") {
        Some(V::String(s)) => !s.trim().is_empty(),
        Some(V::Number(_)) => true,
        _ => false,
    }
}

fn is_public_https_host(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    let bare = h.trim_end_matches('.');
    if bare.is_empty()
        || bare == "localhost"
        || bare.ends_with(".local")
        || bare.ends_with(".internal")
    {
        return false;
    }
    if h.starts_with("127.")
        || h.starts_with("10.")
        || h.starts_with("192.168.")
        || h.starts_with("169.254.")
        || h.starts_with("0.")
    {
        return false;
    }
    if let Some(rest) = h.strip_prefix("172.") {
        if let Some((octet, _)) = rest.split_once('.') {
            if octet.parse::<u8>().is_ok_and(|n| (16..=31).contains(&n)) {
                return false;
            }
        }
    }
    let ipv6 = h.strip_prefix('[').unwrap_or(&h);
    if ipv6.starts_with("::1")
        || ipv6.starts_with("fe80:")
        || ipv6.starts_with("fc")
        || ipv6.starts_with("fd")
    {
        return false;
    }
    h.contains('.')
}

fn build_sinks(settings: &Map<String, V>) -> Vec<Sink> {
    let providers: [(&'static str, &str, &str); 4] = [
        ("slack", "hooks.slack.com", "/services/"),
        ("dooray", "hook.dooray.com", "/services/"),
        ("discord", "discord.com", "/api/webhooks/"),
        ("telegram", "api.telegram.org", "/bot"),
    ];
    let mut sinks = Vec::new();
    for (name, host, prefix) in providers {
        let Some(raw) = settings.get(name).and_then(V::as_str) else {
            continue;
        };
        if raw.is_empty() || (name == "telegram" && !has_telegram_chat(settings)) {
            continue;
        }
        let Ok(url) = Url::parse(raw) else {
            continue;
        };
        if url.scheme() != "https"
            || url.host_str() != Some(host)
            || url.port().is_some()
            || !url.username().is_empty()
            || url.password().is_some()
            || !url.path().starts_with(prefix)
            || (name == "telegram" && !url.path().ends_with("/sendMessage"))
        {
            continue;
        }
        sinks.push(Sink { name, url });
    }
    if let Some(raw) = settings.get("generic").and_then(V::as_str) {
        if !raw.is_empty() {
            if let Ok(url) = Url::parse(raw) {
                if url.scheme() == "https"
                    && url.username().is_empty()
                    && url.password().is_none()
                    && url.host_str().is_some_and(is_public_https_host)
                {
                    sinks.push(Sink { name: "generic", url });
                }
            }
        }
    }
    sinks
}

fn parse_base_url(hub_url: &str) -> Option<String> {
    let candidate = Url::parse(hub_url).ok()?;
    if !matches!(candidate.scheme(), "http" | "https")
        || !candidate.username().is_empty()
        || candidate.password().is_some()
    {
        return None;
    }
    candidate.host_str()?;
    Some(candidate.origin().ascii_serialization())
}

fn build_link(base_url: Option<&str>, target: &str) -> Option<String> {
    let mut url = Url::parse(base_url?).ok()?;
    url.set_path("/");
    url.set_query(None);
    url.set_fragment(None);
    url.query_pairs_mut().append_pair("open", target);
    Some(url.into())
}

fn load_initial(store_path: Option<&PathBuf>) -> Map<String, V> {
    if let Some(path) = store_path {
        if let Ok(file) = sessions::disk::File::open(path.clone()) {
            match file.read() {
                Ok(Some(V::Object(map))) => return map,
                Ok(Some(_)) => return Map::new(),
                Ok(None) => {}
                Err(_) => return Map::new(),
            }
        }
    }
    policy::load("config.json")
        .and_then(|cfg| cfg.get("webhooks").and_then(V::as_object).cloned())
        .unwrap_or_default()
}

fn build_client() -> Option<Client> {
    Client::builder()
        .redirect(Policy::none())
        .timeout(Duration::from_secs(5))
        .https_only(true)
        .build()
        .ok()
}

impl StateData {
    fn new(settings: Map<String, V>, store_path: Option<PathBuf>) -> Self {
        let sinks = build_sinks(&settings);
        let base_url = settings
            .get("hubUrl")
            .and_then(V::as_str)
            .and_then(parse_base_url);
        Self {
            settings,
            sinks,
            base_url,
            revision: new_revision(),
            tests: BTreeMap::new(),
            store_path,
        }
    }

    fn public_config(&self) -> V {
        let has_sink = |name: &str| self.sinks.iter().any(|s| s.name == name);
        json!({
            "testByChannel": true,
            "revision": self.revision,
            "tests": self.tests,
            "hubUrl": self.base_url.as_deref().unwrap_or(""),
            "hasTelegramChat": has_telegram_chat(&self.settings),
            "configured": {
                "slack": has_sink("slack"),
                "dooray": has_sink("dooray"),
                "discord": has_sink("discord"),
                "telegram": has_sink("telegram"),
                "generic": has_sink("generic"),
            },
            "enabled": !self.sinks.is_empty(),
        })
    }

    fn update_config(&mut self, patch: &Map<String, V>) -> std::result::Result<V, &'static str> {
        let mut next = self.settings.clone();
        if let Some(V::String(hub_url)) = patch.get("hubUrl") {
            next.insert("hubUrl".into(), V::String(hub_url.trim().to_owned()));
        }
        if let Some(val) = patch.get("telegramChatId") {
            let trimmed = match val {
                V::String(s) => s.trim().to_owned(),
                V::Number(n) => n.to_string(),
                V::Bool(true) => "true".to_owned(),
                _ => String::new(),
            };
            next.insert("telegramChatId".into(), V::String(trimmed));
        }
        for key in CHANNELS {
            let clear_key = format!("clear_{key}");
            if patch.get(&clear_key).is_some_and(is_truthy) {
                next.insert(key.into(), V::String(String::new()));
                if key == "telegram" {
                    next.insert("telegramChatId".into(), V::String(String::new()));
                }
            } else if let Some(V::String(raw)) = patch.get(key) {
                let trimmed = raw.trim();
                if !trimmed.is_empty() {
                    next.insert(key.into(), V::String(trimmed.to_owned()));
                }
            }
        }
        if patch.get("hubUrl").is_some_and(is_truthy)
            && next
                .get("hubUrl")
                .and_then(V::as_str)
                .and_then(parse_base_url)
                .is_none()
        {
            return Err("허브 링크의 주소를 확인하세요.");
        }
        let valid = build_sinks(&next);
        for key in CHANNELS {
            if patch.get(key).is_some_and(is_truthy) && !valid.iter().any(|s| s.name == key) {
                return Err("채널 주소 또는 필수 입력을 확인하세요.");
            }
        }
        if let Some(ref path) = self.store_path {
            let file = sessions::disk::File::open(path.clone()).map_err(|_| ERR_SAVE)?;
            file.save(&V::Object(next.clone())).map_err(|_| ERR_SAVE)?;
        }
        self.tests.retain(|key, _| {
            let url_same = next.get(key) == self.settings.get(key);
            let tg_ok = key != "telegram"
                || next.get("telegramChatId") == self.settings.get("telegramChatId");
            url_same && tg_ok
        });
        self.base_url = next
            .get("hubUrl")
            .and_then(V::as_str)
            .and_then(parse_base_url);
        self.sinks = valid;
        self.settings = next;
        self.revision = new_revision();
        Ok(self.public_config())
    }
}

impl Service {
    fn open(store_path: Option<PathBuf>) -> Self {
        let initial = load_initial(store_path.as_ref());
        Self {
            state: Mutex::new(StateData::new(initial, store_path)),
            client: build_client(),
        }
    }

    fn enabled(&self) -> bool {
        self.state
            .lock()
            .is_ok_and(|state| !state.sinks.is_empty())
    }

    fn public_config(&self) -> V {
        self.state
            .lock()
            .map(|state| state.public_config())
            .unwrap_or_else(|_| json!({ "testByChannel": true, "enabled": false, "configured": {} }))
    }

    fn snapshot_delivery(
        &self,
        channel: Option<&str>,
    ) -> (Vec<Sink>, Option<String>, Option<V>) {
        let Ok(state) = self.state.lock() else {
            return (Vec::new(), None, None);
        };
        let sinks = state
            .sinks
            .iter()
            .filter(|s| channel.is_none_or(|ch| s.name == ch))
            .cloned()
            .collect();
        (
            sinks,
            state.base_url.clone(),
            state.settings.get("telegramChatId").cloned(),
        )
    }

    async fn deliver(
        &self,
        sinks: Vec<Sink>,
        base_url: Option<String>,
        chat_id: Option<V>,
        message: &str,
        target: &str,
    ) -> Vec<V> {
        let timestamp = now_iso();
        let mut results = Vec::with_capacity(sinks.len());
        for sink in sinks {
            let body = sink.payload(
                message,
                target,
                base_url.as_deref(),
                chat_id.as_ref(),
                &timestamp,
            );
            let (ok, status) = match self.client.as_ref() {
                Some(client) => match client.post(sink.url.clone()).json(&body).send().await {
                    Ok(res) => {
                        let status = res.status().as_u16();
                        let ok = res.status().is_success();
                        if !ok {
                            eprintln!("Hub webhook {} returned HTTP {status}", sink.name);
                        }
                        (ok, status)
                    }
                    Err(_) => {
                        eprintln!("Hub webhook {} delivery failed", sink.name);
                        (false, 0)
                    }
                },
                None => (false, 0),
            };
            results.push(json!({ "name": sink.name, "ok": ok, "status": status }));
        }
        results
    }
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

fn err_reply(status: StatusCode, msg: &str) -> Reply {
    (status, Json(json!({ "ok": false, "error": msg })))
}

async fn get_config() -> Reply {
    (
        StatusCode::OK,
        Json(json!({ "ok": true, "webhooks": SERVICE.public_config() })),
    )
}

async fn post_config(headers: HeaderMap, body: Bytes) -> Reply {
    if !sessions::local(&headers) {
        return err_reply(StatusCode::FORBIDDEN, ERR_LOCAL);
    }
    let patch = parse_body(&body);
    let outcome = tokio::task::spawn_blocking(move || {
        let Ok(mut state) = SERVICE.state.lock() else {
            return Err((StatusCode::SERVICE_UNAVAILABLE, ERR_SAVE));
        };
        if let Some(rev) = patch.get("revision").and_then(V::as_str) {
            if !rev.is_empty() && rev != state.revision {
                return Err((StatusCode::CONFLICT, ERR_CONFLICT));
            }
        }
        state
            .update_config(&patch)
            .map_err(|_| (StatusCode::BAD_REQUEST, ERR_SAVE))
    })
    .await;
    match outcome {
        Ok(Ok(saved)) => (StatusCode::OK, Json(json!({ "ok": true, "webhooks": saved }))),
        Ok(Err((code, msg))) => err_reply(code, msg),
        Err(_) => err_reply(StatusCode::BAD_REQUEST, ERR_SAVE),
    }
}

async fn post_test(headers: HeaderMap, body: Bytes) -> Reply {
    if !sessions::local(&headers) {
        return err_reply(StatusCode::FORBIDDEN, ERR_LOCAL);
    }
    let payload = parse_body(&body);
    let (revision, sink, base_url, chat_id) = {
        let Ok(state) = SERVICE.state.lock() else {
            return err_reply(StatusCode::SERVICE_UNAVAILABLE, ERR_NO_ACTIVE);
        };
        if state.sinks.is_empty() {
            return err_reply(StatusCode::BAD_REQUEST, ERR_NO_ACTIVE);
        }
        let req_rev = payload.get("revision").and_then(V::as_str);
        if req_rev != Some(state.revision.as_str()) {
            return err_reply(StatusCode::CONFLICT, ERR_CONFLICT);
        }
        let Some(channel) = payload.get("channel").and_then(V::as_str) else {
            return err_reply(StatusCode::BAD_REQUEST, ERR_CHANNEL);
        };
        let Some(sink) = state.sinks.iter().find(|s| s.name == channel).cloned() else {
            return err_reply(StatusCode::BAD_REQUEST, ERR_CHANNEL);
        };
        (
            state.revision.clone(),
            sink,
            state.base_url.clone(),
            state.settings.get("telegramChatId").cloned(),
        )
    };
    let results = SERVICE
        .deliver(vec![sink], base_url, chat_id, "웹훅 연결 테스트 알림", "home")
        .await;
    let tests = {
        let Ok(mut state) = SERVICE.state.lock() else {
            return err_reply(StatusCode::SERVICE_UNAVAILABLE, ERR_NO_ACTIVE);
        };
        if state.revision == revision {
            let at = crate::usage::millis();
            for item in &results {
                if let Some(name) = item.get("name").and_then(V::as_str) {
                    let ok = item.get("ok").and_then(V::as_bool).unwrap_or(false);
                    let status = item
                        .get("status")
                        .and_then(V::as_u64)
                        .unwrap_or(0)
                        .min(u16::MAX as u64) as u16;
                    state
                        .tests
                        .insert(name.to_owned(), TestResult { ok, status, at });
                }
            }
        }
        json!(state.tests)
    };
    let any_ok = results.iter().any(|r| r.get("ok").and_then(V::as_bool) == Some(true));
    (
        StatusCode::OK,
        Json(json!({ "ok": any_ok, "results": results, "tests": tests })),
    )
}

pub(crate) fn router() -> Router<Hub> {
    Router::new()
        .route("/api/webhooks", get(get_config).post(post_config))
        .route("/api/webhooks/test", post(post_test))
}

fn term_id(v: &V) -> Option<String> {
    match v {
        V::String(s) if !s.is_empty() => Some(s.clone()),
        V::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn is_attention(term: &V) -> bool {
    is_truthy(&term["needsInput"])
        || matches!(
            term["startupBlock"].as_str(),
            Some("permission" | "confirmation" | "folder-trust")
        )
}

pub(crate) fn transitions(
    prior_terms: Option<&HashMap<String, V>>,
    prior_gpu: Option<&HashSet<String>>,
    terms: &[V],
    gpu: &V,
) -> (HashMap<String, V>, HashSet<String>, Vec<(&'static str, String)>) {
    let mut current_terms = HashMap::new();
    let mut events = Vec::new();
    for term in terms {
        let Some(agent) = term.get("agent").and_then(V::as_str) else {
            continue;
        };
        if agent.is_empty() || agent == "shell" {
            continue;
        }
        let Some(id) = term_id(&term["id"]) else {
            continue;
        };
        current_terms.insert(id, term.clone());
    }
    if let Some(prev) = prior_terms {
        for (id, term) in &current_terms {
            let Some(before) = prev.get(id) else {
                continue;
            };
            let attention = is_attention(term);
            let was_attention = is_attention(before);
            if attention && !was_attention {
                events.push(("터미널 입력 또는 승인 대기", format!("t:{id}")));
            } else if before["exited"].is_null()
                && term["exited"].as_f64().is_some_and(|code| code != 0.0)
            {
                events.push(("터미널 오류 종료", format!("t:{id}")));
            } else if !attention
                && before["status"] == "busy"
                && (term["status"] == "idle" || term["exited"].as_f64() == Some(0.0))
            {
                let turn_ended = term["turnEndedAt"].as_f64().unwrap_or(0.0);
                let last_input = term["lastInputAt"].as_f64().unwrap_or(0.0);
                let aborted = is_truthy(&term["turnAborted"])
                    && (!is_truthy(&term["turnEndedAt"]) || turn_ended >= last_input);
                let outcome = term["directOutcome"]
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .unwrap_or(if is_truthy(&term["turnStoppedAt"]) || aborted {
                        "stopped"
                    } else {
                        "done"
                    });
                let message = match outcome {
                    "stopped" => "터미널 작업 중단",
                    "failed" => "터미널 작업 실패",
                    _ => "터미널 작업 완료",
                };
                events.push((message, format!("t:{id}")));
            }
        }
    }
    let mut errors = HashSet::new();
    if let Some(gpus) = gpu.get("gpus").and_then(V::as_array) {
        for g in gpus {
            if is_truthy(&g["error"]) {
                let key = g
                    .get("key")
                    .and_then(V::as_str)
                    .filter(|s| !s.is_empty())
                    .or_else(|| g.get("host").and_then(V::as_str).filter(|s| !s.is_empty()))
                    .unwrap_or("local");
                errors.insert(key.to_owned());
            }
        }
    }
    if is_truthy(&gpu["error"]) {
        errors.insert("probe".to_owned());
    }
    if let Some(prev_gpu) = prior_gpu {
        if errors.iter().any(|key| !prev_gpu.contains(key)) {
            events.push(("GPU 상태 확인 필요", "gpu".to_owned()));
        }
    }
    (current_terms, errors, events)
}

pub(crate) fn start(hub: Hub) {
    if !crate::instance::enabled(hub.port, "CCD_WATCHDOG") {
        return;
    }
    let mut stop = hub.stop.subscribe();
    tokio::spawn(async move {
        let mut prior_terms: Option<HashMap<String, V>> = None;
        let mut prior_gpu: Option<HashSet<String>> = None;
        loop {
            tokio::select! {
                _ = stop.changed() => return,
                _ = tokio::time::sleep(Duration::from_secs(10)) => {}
            }
            if !SERVICE.enabled() {
                prior_terms = None;
                prior_gpu = None;
                continue;
            }
            let Ok((terms, _)) = hub.host.display(&hub.auth.token).await else {
                continue;
            };
            let gpu = tokio::task::spawn_blocking(move || {
                let devices = super::gpu_devices();
                if devices.is_null() {
                    json!({ "gpus": [], "error": "로컬 GPU 사용량을 확인할 수 없습니다." })
                } else {
                    json!({ "gpus": devices })
                }
            })
            .await
            .unwrap_or_else(|_| json!({ "gpus": [] }));
            let (next_terms, next_gpu, events) =
                transitions(prior_terms.as_ref(), prior_gpu.as_ref(), &terms, &gpu);
            prior_terms = Some(next_terms);
            prior_gpu = Some(next_gpu);
            if !events.is_empty() {
                let (sinks, base_url, chat_id) = SERVICE.snapshot_delivery(None);
                if !sinks.is_empty() {
                    for (message, target) in events {
                        let sinks = sinks.clone();
                        let base_url = base_url.clone();
                        let chat_id = chat_id.clone();
                        tokio::spawn(async move {
                            let _ = SERVICE
                                .deliver(sinks, base_url, chat_id, message, &target)
                                .await;
                        });
                    }
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn map(v: V) -> Map<String, V> {
        v.as_object().cloned().unwrap_or_default()
    }

    #[test]
    fn public_https_host_rejects_ssrf_and_private_targets() {
        for bad in [
            "",
            "localhost",
            "LOCALHOST",
            "localhost.",
            "printer.local",
            "api.internal",
            "intranet",
            "127.0.0.1",
            "127.1.2.3",
            "10.0.0.1",
            "192.168.1.10",
            "169.254.169.254",
            "0.0.0.0",
            "172.16.0.1",
            "172.24.5.6",
            "172.31.255.255",
            "::1",
            "[::1]",
            "fe80::1",
            "[fe80::1]",
            "fc00::1",
            "[fc00::1]",
            "fd12::1",
            "[fd12::1]",
        ] {
            assert!(!is_public_https_host(bad), "expected reject for {bad}");
        }
        for good in [
            "hooks.example.org",
            "172.15.0.1",
            "172.32.0.1",
            "notify.company.io",
        ] {
            assert!(is_public_https_host(good), "expected accept for {good}");
        }
    }

    #[test]
    fn build_sinks_validates_all_providers_and_rejects_bad_urls() {
        let valid = map(json!({
            "slack": "https://hooks.slack.com/services/T0/B0/X",
            "dooray": "https://hook.dooray.com/services/1/2/3",
            "discord": "https://discord.com/api/webhooks/1/tok",
            "telegram": "https://api.telegram.org/botdemo/sendMessage",
            "telegramChatId": 12345,
            "generic": "https://hooks.example.org/notify/secret",
        }));
        let names: Vec<_> = build_sinks(&valid).into_iter().map(|s| s.name).collect();
        assert_eq!(names, vec!["slack", "dooray", "discord", "telegram", "generic"]);

        // Reject port, credentials, http, wrong host, wrong prefix, missing chatId/sendMessage
        let rejected = [
            json!({ "slack": "http://hooks.slack.com/services/a" }),
            json!({ "slack": "https://hooks.slack.com:8443/services/a" }),
            json!({ "slack": "https://user:pass@hooks.slack.com/services/a" }),
            json!({ "slack": "https://evil.com/services/a" }),
            json!({ "slack": "https://hooks.slack.com/other/a" }),
            json!({ "dooray": "https://hook.dooray.com/other/a" }),
            json!({ "dooray": "https://hook.dooray.com:9000/services/a" }),
            json!({ "discord": "https://discord.com/webhooks/1/tok" }),
            json!({ "discord": "https://user@discord.com/api/webhooks/1/tok" }),
            json!({ "telegram": "https://api.telegram.org/botdemo/sendMessage" }),
            json!({ "telegram": "https://api.telegram.org/botdemo/sendPhoto", "telegramChatId": "1" }),
            json!({ "telegram": "https://api.telegram.org/notbot/sendMessage", "telegramChatId": "1" }),
            json!({ "generic": "http://hooks.example.org/notify" }),
            json!({ "generic": "https://127.0.0.1/x" }),
            json!({ "generic": "https://192.168.1.1/x" }),
            json!({ "generic": "https://user:pass@hooks.example.org/x" }),
            json!({ "generic": "https://2130706433/x" }),
            json!({ "generic": "https://[::1]/x" }),
        ];
        for cfg in rejected {
            assert!(build_sinks(&map(cfg.clone())).is_empty(), "expected reject: {cfg}");
        }
    }

    #[test]
    fn parse_base_url_and_payloads_strip_secrets() {
        assert_eq!(
            parse_base_url("https://hub.example.test/?t=secret"),
            Some("https://hub.example.test".into())
        );
        assert_eq!(
            parse_base_url("http://127.0.0.1:7777/foo?k=1"),
            Some("http://127.0.0.1:7777".into())
        );
        assert_eq!(parse_base_url("https://user:pass@hub.example.test/"), None);
        assert_eq!(parse_base_url("ftp://hub.example.test/"), None);

        let sinks = build_sinks(&map(json!({
            "slack": "https://hooks.slack.com/services/demo",
            "dooray": "https://hook.dooray.com/services/demo",
            "discord": "https://discord.com/api/webhooks/demo",
            "telegram": "https://api.telegram.org/botdemo/sendMessage",
            "telegramChatId": 123,
            "generic": "https://hooks.example.org/notify/demo",
        })));
        let base = parse_base_url("https://hub.example.test/?t=secret");
        for sink in &sinks {
            let body = sink.payload(
                "Test",
                "t:32",
                base.as_deref(),
                Some(&json!(123)),
                "2026-01-01T00:00:00.000Z",
            );
            let txt = body["text"]
                .as_str()
                .or_else(|| body["content"].as_str())
                .unwrap();
            assert!(txt.contains("hub.example.test/?open=t%3A32"), "got {txt}");
            assert!(!txt.contains("secret"));
            if sink.name == "telegram" {
                assert_eq!(body["chat_id"], 123);
                assert_eq!(body["link_preview_options"]["is_disabled"], true);
            }
            if sink.name == "dooray" {
                assert_eq!(body["botName"], "Agent CLI Hub");
            }
            if sink.name == "discord" {
                assert_eq!(body["allowed_mentions"]["parse"], json!([]));
            }
            if sink.name == "generic" {
                assert_eq!(body["event"], "Test");
                assert_eq!(body["target"], "t:32");
                assert_eq!(body["timestamp"], "2026-01-01T00:00:00.000Z");
            }
        }
    }

    #[test]
    fn update_config_persists_clears_invalidates_stale_tests_and_hides_secrets() {
        let dir = tempfile::tempdir().unwrap();
        let store = dir.path().join("webhooks.json");
        let mut state = StateData::new(Map::new(), Some(store.clone()));
        let rev0 = state.revision.clone();

        let saved = state
            .update_config(&map(json!({
                "hubUrl": "https://hub.example.org/foo?key=test-only",
                "slack": "https://hooks.slack.com/services/one",
                "discord": "https://discord.com/api/webhooks/two",
                "telegram": "https://api.telegram.org/botdemo/sendMessage",
                "telegramChatId": "12345",
            })))
            .unwrap();
        assert_ne!(state.revision, rev0);
        assert_eq!(saved["enabled"], true);
        assert_eq!(saved["testByChannel"], true);
        assert_eq!(saved["hubUrl"], "https://hub.example.org");
        assert_eq!(saved["hasTelegramChat"], true);
        let serialized = saved.to_string();
        for secret in ["12345", "services", "botdemo", "two", "test-only"] {
            assert!(!serialized.contains(secret), "leaked {secret}");
        }
        assert!(store.is_file());

        state
            .tests
            .insert("slack".into(), TestResult { ok: false, status: 400, at: 1 });
        state
            .tests
            .insert("discord".into(), TestResult { ok: true, status: 204, at: 2 });
        state
            .tests
            .insert("telegram".into(), TestResult { ok: true, status: 200, at: 3 });

        let rev1 = state.revision.clone();
        assert!(state
            .update_config(&map(json!({ "slack": "https://other.example.org" })))
            .is_err());
        assert_eq!(state.revision, rev1);

        let cleared = state
            .update_config(&map(json!({ "clear_telegram": true, "clear_slack": true })))
            .unwrap();
        assert_ne!(cleared["revision"], rev1);
        assert_eq!(cleared["hasTelegramChat"], false);
        assert_eq!(cleared["configured"]["slack"], false);
        assert_eq!(cleared["configured"]["telegram"], false);
        assert_eq!(cleared["configured"]["discord"], true);
        assert_eq!(
            state.tests.keys().map(String::as_str).collect::<Vec<_>>(),
            vec!["discord"]
        );

        // Changing telegramChatId alone clears telegram test result when present
        state
            .update_config(&map(json!({
                "telegram": "https://api.telegram.org/botdemo/sendMessage",
                "telegramChatId": "111",
            })))
            .unwrap();
        state
            .tests
            .insert("telegram".into(), TestResult { ok: true, status: 200, at: 4 });
        state
            .update_config(&map(json!({ "telegramChatId": "222" })))
            .unwrap();
        assert!(!state.tests.contains_key("telegram"));
        assert!(state.tests.contains_key("discord"));
    }

    #[test]
    fn transitions_detect_attention_exit_completion_abort_failure_and_gpu_error() {
        let initial_terms = vec![
            json!({ "id": 1, "agent": "claude", "status": "busy", "exited": null }),
            json!({ "id": 2, "agent": "codex", "status": "busy", "exited": null }),
            json!({ "id": 3, "agent": "claude", "status": "busy", "exited": null }),
            json!({ "id": 4, "agent": "claude", "status": "busy", "exited": null }),
            json!({ "id": 5, "agent": "shell", "status": "busy", "exited": null }),
        ];
        let gpu_ok = json!({ "gpus": [{ "key": "local:0", "error": null }], "error": null });

        // First sample emits nothing
        let (p_terms, p_gpu, ev0) = transitions(None, None, &initial_terms, &gpu_ok);
        assert!(ev0.is_empty());

        let next_terms = vec![
            json!({ "id": 1, "agent": "claude", "status": "idle", "needsInput": true, "exited": null }),
            json!({ "id": 2, "agent": "codex", "status": "exited", "exited": 2 }),
            json!({ "id": 3, "agent": "claude", "status": "idle", "exited": null, "turnAborted": true }),
            json!({ "id": 4, "agent": "claude", "status": "idle", "exited": null, "directOutcome": "failed" }),
            json!({ "id": 5, "agent": "shell", "status": "idle", "exited": 1 }),
        ];
        let gpu_err = json!({ "gpus": [{ "key": "local:0", "error": "timeout" }], "error": null });
        let (p_terms2, p_gpu2, ev1) = transitions(Some(&p_terms), Some(&p_gpu), &next_terms, &gpu_err);
        assert!(ev1.contains(&("터미널 입력 또는 승인 대기", "t:1".into())));
        assert!(ev1.contains(&("터미널 오류 종료", "t:2".into())));
        assert!(ev1.contains(&("터미널 작업 중단", "t:3".into())));
        assert!(ev1.contains(&("터미널 작업 실패", "t:4".into())));
        assert!(ev1.contains(&("GPU 상태 확인 필요", "gpu".into())));
        assert!(!ev1.iter().any(|(_, t)| t == "t:5"));

        // Same GPU error does not repeat; busy -> idle done emits completion
        let done_terms = vec![
            json!({ "id": 6, "agent": "claude", "status": "busy", "exited": null }),
        ];
        let (p_terms3, p_gpu3, ev2) = transitions(Some(&p_terms2), Some(&p_gpu2), &done_terms, &gpu_err);
        assert!(ev2.is_empty());
        let done_terms2 = vec![
            json!({ "id": 6, "agent": "claude", "status": "idle", "exited": null }),
        ];
        let (_, _, ev3) = transitions(Some(&p_terms3), Some(&p_gpu3), &done_terms2, &gpu_err);
        assert_eq!(ev3, vec![("터미널 작업 완료", "t:6".into())]);
    }
}
