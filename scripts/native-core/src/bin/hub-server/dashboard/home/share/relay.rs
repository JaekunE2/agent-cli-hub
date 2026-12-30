use super::store::ShareStore;
use aes_gcm::{Aes256Gcm, KeyInit, aead::Aead};
use base64::{
    Engine,
    engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
};
use serde_json::{Value as V, json};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    future::Future,
    pin::Pin,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::task::JoinHandle;

pub(super) type PayloadCollector =
    Arc<dyn Fn() -> Pin<Box<dyn Future<Output = V> + Send>> + Send + Sync>;

const MIN_TTL_MS: f64 = 60_000.0;
const MAX_TTL_MS: f64 = 24.0 * 3_600_000.0;
const DEFAULT_TTL_MINUTES: f64 = 60.0;
const PUSH_TIMEOUT: Duration = Duration::from_secs(10);
const ROOM_CREATE_TIMEOUT: Duration = Duration::from_secs(10);
const CONTROL_TIMEOUT: Duration = Duration::from_secs(8);

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

fn json_i64(v: &V) -> Option<i64> {
    v.as_i64()
        .or_else(|| v.as_f64().filter(|f| f.is_finite()).map(|f| f as i64))
        .filter(|&n| n != 0)
}

fn encode_component(s: &str) -> String {
    const SET: &percent_encoding::AsciiSet = &percent_encoding::NON_ALPHANUMERIC
        .remove(b'-')
        .remove(b'_')
        .remove(b'.')
        .remove(b'~');
    percent_encoding::utf8_percent_encode(s, SET).to_string()
}

fn is_valid_sug_id(s: &str) -> bool {
    (4..=40).contains(&s.len())
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

pub(super) fn to_base64url(bytes: &[u8]) -> String {
    URL_SAFE_NO_PAD.encode(bytes)
}

#[cfg(test)]
pub(super) fn from_base64url(s: &str) -> Result<Vec<u8>, String> {
    let trimmed = s.trim().trim_end_matches('=');
    URL_SAFE_NO_PAD
        .decode(trimmed)
        .map_err(|_| "잘못된 base64url 문자열입니다.".to_string())
}

pub(super) fn normalize_relay_url(raw: &str) -> Result<String, String> {
    let u = reqwest::Url::parse(raw.trim())
        .map_err(|_| "올바른 릴레이 URL을 입력하세요.".to_string())?;
    let host = u.host_str().unwrap_or("");
    let is_local = host.eq_ignore_ascii_case("127.0.0.1") || host.eq_ignore_ascii_case("localhost");
    let scheme = u.scheme();
    if scheme != "https" && !(is_local && scheme == "http") {
        return Err("릴레이 URL은 https:// (또는 로컬 테스트용 http://127.0.0.1)여야 합니다.".to_string());
    }
    let origin = u.origin().ascii_serialization();
    let path = u.path().trim_end_matches('/');
    Ok(format!("{origin}{path}"))
}

// AES-256-GCM concatenating ciphertext || authTag (16 bytes), matching Web Crypto and Node.
pub(super) fn encrypt_payload(obj: &V, key: &[u8; 32]) -> Result<(String, String), String> {
    let mut iv = [0u8; 12];
    getrandom::fill(&mut iv).map_err(|_| "난수를 생성하지 못했습니다.".to_string())?;
    let plaintext =
        serde_json::to_vec(obj).map_err(|_| "페이로드 직렬화에 실패했습니다.".to_string())?;
    let cipher =
        Aes256Gcm::new_from_slice(key).map_err(|_| "AES-256 키 오류입니다.".to_string())?;
    let ciphertext = cipher
        .encrypt(&iv.into(), plaintext.as_slice())
        .map_err(|_| "암호화에 실패했습니다.".to_string())?;
    Ok((STANDARD.encode(iv), STANDARD.encode(ciphertext)))
}

pub(super) fn decrypt_payload(iv_b64: &str, ct_b64: &str, key: &[u8; 32]) -> Result<V, String> {
    let iv_bytes = STANDARD
        .decode(iv_b64)
        .map_err(|_| "잘못된 IV 형식입니다.".to_string())?;
    let iv: [u8; 12] = iv_bytes
        .try_into()
        .map_err(|_| "IV 길이는 12바이트여야 합니다.".to_string())?;
    let combined = STANDARD
        .decode(ct_b64)
        .map_err(|_| "잘못된 암호문 형식입니다.".to_string())?;
    if combined.len() < 16 {
        return Err("암호문이 너무 짧습니다.".to_string());
    }
    let cipher =
        Aes256Gcm::new_from_slice(key).map_err(|_| "AES-256 키 오류입니다.".to_string())?;
    let plaintext = cipher
        .decrypt(&iv.into(), combined.as_slice())
        .map_err(|_| "복호화에 실패했습니다.".to_string())?;
    serde_json::from_slice(&plaintext)
        .map_err(|_| "복호화된 JSON 파싱에 실패했습니다.".to_string())
}

struct ActiveRelay {
    key: [u8; 32],
    write_token: String,
    relay_url: String,
    room_id: String,
    seq: u64,
    last_hash: String,
    expires_at: i64,
    collector: PayloadCollector,
    stopping: bool,
    poll_handle: Option<JoinHandle<()>>,
}

struct RelayInner {
    store: ShareStore,
    client: reqwest::Client,
    poll_ms: u64,
    active: Mutex<HashMap<String, Arc<Mutex<ActiveRelay>>>>,
}

#[derive(Clone)]
pub(super) struct RelayManager {
    inner: Arc<RelayInner>,
}

impl RelayManager {
    pub(super) fn new(store: ShareStore, poll_ms: u64) -> Self {
        let client = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            inner: Arc::new(RelayInner {
                store,
                client,
                poll_ms,
                active: Mutex::new(HashMap::new()),
            }),
        }
    }

    pub(super) async fn start_live_relay(
        &self,
        session_key: String,
        relay_url: String,
        relay_secret: String,
        ttl_minutes: f64,
        collector: PayloadCollector,
    ) -> Result<V, String> {
        let clean_url = normalize_relay_url(&relay_url)?;
        let minutes = if ttl_minutes.is_finite() && ttl_minutes > 0.0 {
            ttl_minutes
        } else {
            DEFAULT_TTL_MINUTES
        };
        let ttl_ms = (minutes * 60_000.0).round().clamp(MIN_TTL_MS, MAX_TTL_MS) as i64;

        let mut req = self
            .inner
            .client
            .post(format!("{clean_url}/api/rooms"))
            .timeout(ROOM_CREATE_TIMEOUT)
            .json(&json!({ "ttlMs": ttl_ms }));
        if !relay_secret.is_empty() {
            req = req.header("X-Relay-Secret", relay_secret);
        }

        let res = req
            .send()
            .await
            .map_err(|e| format!("릴레이 방 생성 실패 ({e})"))?;
        if !res.status().is_success() {
            return Err(format!(
                "릴레이 방 생성 실패 (HTTP {})",
                res.status().as_u16()
            ));
        }

        let created: V = res
            .json()
            .await
            .map_err(|_| "릴레이 응답 JSON을 읽지 못했습니다.".to_string())?;
        let room_id = created["roomId"].as_str().unwrap_or("").to_string();
        let write_token = created["writeToken"].as_str().unwrap_or("").to_string();
        if room_id.is_empty() || write_token.is_empty() {
            return Err("릴레이 응답에 roomId 또는 writeToken이 없습니다.".to_string());
        }
        let expires_at = json_i64(&created["expiresAt"]).unwrap_or_else(|| now_ms() + ttl_ms);

        let mut key = [0u8; 32];
        getrandom::fill(&mut key).map_err(|_| "암호화 키를 생성하지 못했습니다.".to_string())?;
        let mut id_bytes = [0u8; 6];
        getrandom::fill(&mut id_bytes).map_err(|_| "공유 ID를 생성하지 못했습니다.".to_string())?;
        let share_id = format!("relay-{}", crate::hex(&id_bytes));
        let view_url = format!(
            "{clean_url}/s/{}#k={}",
            encode_component(&room_id),
            to_base64url(&key)
        );

        let entry = Arc::new(Mutex::new(ActiveRelay {
            key,
            write_token: write_token.clone(),
            relay_url: clean_url.clone(),
            room_id: room_id.clone(),
            seq: 0,
            last_hash: String::new(),
            expires_at,
            collector,
            stopping: false,
            poll_handle: None,
        }));

        {
            let mut map = self
                .inner
                .active
                .lock()
                .map_err(|_| "릴레이 상태 잠금에 실패했습니다.".to_string())?;
            map.insert(share_id.clone(), Arc::clone(&entry));
        }

        let initial = match self.push_one(&share_id, true).await {
            Ok(v) => v,
            Err(err) => {
                if let Ok(mut map) = self.inner.active.lock() {
                    map.remove(&share_id);
                }
                return Err(err);
            }
        };

        let now = now_ms();
        let seq = initial["seq"].as_u64().unwrap_or(1);
        let record = json!({
            "id": share_id,
            "kind": "relay",
            "sessionKey": session_key,
            "roomId": room_id,
            "relayUrl": clean_url,
            "viewUrl": view_url,
            "writeToken": write_token,
            "seq": seq,
            "expiresAt": expires_at,
            "createdAt": now,
            "updatedAt": now,
            "lastPushAt": now,
            "active": true,
        });
        let _ = self.inner.store.upsert(record.clone());

        let interval_ms = self.inner.poll_ms.max(1);
        let mgr = self.clone();
        let sid = share_id.clone();
        let handle = tokio::spawn(async move {
            let mut ticker = tokio::time::interval(Duration::from_millis(interval_ms));
            ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            // Skip immediate first tick since the initial push already ran.
            ticker.tick().await;
            loop {
                ticker.tick().await;
                let current = mgr
                    .inner
                    .active
                    .lock()
                    .ok()
                    .and_then(|m| m.get(&sid).cloned());
                let Some(ctx) = current else { break };
                let stopping = ctx.lock().map(|e| e.stopping).unwrap_or(true);
                if stopping {
                    break;
                }
                let _ = mgr.push_one(&sid, false).await;
            }
        });

        if let Ok(mut ctx) = entry.lock() {
            if ctx.stopping {
                handle.abort();
            } else {
                ctx.poll_handle = Some(handle);
            }
        } else {
            handle.abort();
        }

        Ok(self.public_record(&record))
    }

    pub(super) async fn push_one(&self, share_id: &str, force: bool) -> Result<V, String> {
        let Some(entry) = self
            .inner
            .active
            .lock()
            .ok()
            .and_then(|m| m.get(share_id).cloned())
        else {
            return Ok(json!({ "skipped": true }));
        };

        let (expires_at, collector, relay_url, room_id, write_token, key, last_hash) = {
            let ctx = entry
                .lock()
                .map_err(|_| "릴레이 상태 잠금에 실패했습니다.".to_string())?;
            if ctx.stopping {
                return Ok(json!({ "skipped": true }));
            }
            (
                ctx.expires_at,
                Arc::clone(&ctx.collector),
                ctx.relay_url.clone(),
                ctx.room_id.clone(),
                ctx.write_token.clone(),
                ctx.key,
                ctx.last_hash.clone(),
            )
        };

        if expires_at > 0 && now_ms() >= expires_at {
            let _ = self.stop_live_relay(share_id, false).await;
            return Ok(json!({ "expired": true }));
        }

        let payload = (collector)().await;
        let json_hash = {
            let messages_json =
                serde_json::to_string(&payload["messages"]).unwrap_or_else(|_| "null".to_string());
            let diff_str = payload["diff"].as_str().unwrap_or("");
            let mut hasher = Sha256::new();
            hasher.update(messages_json.as_bytes());
            hasher.update(diff_str.as_bytes());
            crate::hex(&hasher.finalize())
        };

        if !force && json_hash == last_hash {
            return Ok(json!({ "unchanged": true }));
        }

        let (iv, ciphertext) = encrypt_payload(&payload, &key)?;
        let seq = {
            let mut ctx = entry
                .lock()
                .map_err(|_| "릴레이 상태 잠금에 실패했습니다.".to_string())?;
            if ctx.stopping {
                return Ok(json!({ "skipped": true }));
            }
            ctx.seq += 1;
            ctx.seq
        };

        let url = format!("{relay_url}/api/rooms/{}/push", encode_component(&room_id));
        let res = self
            .inner
            .client
            .post(url)
            .bearer_auth(&write_token)
            .timeout(PUSH_TIMEOUT)
            .json(&json!({
                "iv": iv,
                "ciphertext": ciphertext,
                "seq": seq,
            }))
            .send()
            .await
            .map_err(|e| format!("릴레이 푸시 실패 ({e})"))?;
        if !res.status().is_success() {
            return Err(format!("릴레이 푸시 실패 (HTTP {})", res.status().as_u16()));
        }

        if let Ok(mut ctx) = entry.lock() {
            if !ctx.stopping {
                ctx.last_hash = json_hash;
            }
        }

        if let Some(mut rec) = self.inner.store.get(share_id) {
            let now = now_ms();
            rec["seq"] = json!(seq);
            rec["updatedAt"] = json!(now);
            rec["lastPushAt"] = json!(now);
            let _ = self.inner.store.upsert(rec);
        }

        Ok(json!({ "ok": true, "seq": seq }))
    }

    pub(super) async fn stop_live_relay(
        &self,
        share_id: &str,
        remote_delete: bool,
    ) -> Result<V, String> {
        let removed = self
            .inner
            .active
            .lock()
            .ok()
            .and_then(|mut m| m.remove(share_id));

        let (mut relay_url, mut room_id, mut write_token) = (String::new(), String::new(), String::new());
        if let Some(entry) = removed {
            if let Ok(mut ctx) = entry.lock() {
                ctx.stopping = true;
                if let Some(handle) = ctx.poll_handle.take() {
                    handle.abort();
                }
                relay_url = ctx.relay_url.clone();
                room_id = ctx.room_id.clone();
                write_token = ctx.write_token.clone();
            }
        }

        if let Some(rec) = self.inner.store.get(share_id) {
            if relay_url.is_empty() {
                relay_url = rec["relayUrl"].as_str().unwrap_or("").to_string();
            }
            if room_id.is_empty() {
                room_id = rec["roomId"].as_str().unwrap_or("").to_string();
            }
            if write_token.is_empty() {
                write_token = rec["writeToken"].as_str().unwrap_or("").to_string();
            }
        }

        if remote_delete && !relay_url.is_empty() && !room_id.is_empty() && !write_token.is_empty() {
            let url = format!("{relay_url}/api/rooms/{}", encode_component(&room_id));
            let _ = self
                .inner
                .client
                .delete(url)
                .bearer_auth(&write_token)
                .timeout(CONTROL_TIMEOUT)
                .send()
                .await;
        }

        let _ = self.inner.store.remove(share_id);
        Ok(json!({ "ok": true, "id": share_id, "revoked": true }))
    }

    pub(super) fn stop_all(&self) {
        let entries: Vec<Arc<Mutex<ActiveRelay>>> = match self.inner.active.lock() {
            Ok(mut m) => m.drain().map(|(_, v)| v).collect(),
            Err(_) => return,
        };
        for entry in entries {
            if let Ok(mut ctx) = entry.lock() {
                ctx.stopping = true;
                if let Some(handle) = ctx.poll_handle.take() {
                    handle.abort();
                }
            }
        }
    }

    pub(super) fn public_record(&self, rec: &V) -> V {
        let Some(mut obj) = rec.as_object().cloned() else {
            return V::Null;
        };
        obj.remove("writeToken");
        let id = obj.get("id").and_then(V::as_str).unwrap_or("");
        let in_active = self
            .inner
            .active
            .lock()
            .map(|m| m.contains_key(id))
            .unwrap_or(false);
        let rec_active = obj.get("active").and_then(V::as_bool).unwrap_or(false);
        let expires_at = obj.get("expiresAt").and_then(json_i64).unwrap_or(0);
        let not_expired = expires_at == 0 || expires_at > now_ms();
        obj.insert("active".to_string(), json!(in_active || (rec_active && not_expired)));
        V::Object(obj)
    }

    fn active_credentials(&self, share_id: &str) -> Result<(String, String, String, [u8; 32]), String> {
        let entry = self
            .inner
            .active
            .lock()
            .ok()
            .and_then(|m| m.get(share_id).cloned())
            .ok_or_else(|| "활성 E2EE 릴레이 공유를 찾을 수 없습니다.".to_string())?;
        let ctx = entry
            .lock()
            .map_err(|_| "릴레이 상태 잠금에 실패했습니다.".to_string())?;
        if ctx.stopping {
            return Err("활성 E2EE 릴레이 공유를 찾을 수 없습니다.".to_string());
        }
        Ok((
            ctx.relay_url.clone(),
            ctx.room_id.clone(),
            ctx.write_token.clone(),
            ctx.key,
        ))
    }

    pub(super) async fn fetch_suggestions(&self, share_id: &str) -> Result<Vec<V>, String> {
        let (relay_url, room_id, write_token, key) = self.active_credentials(share_id)?;
        let url = format!(
            "{relay_url}/api/rooms/{}/suggestions",
            encode_component(&room_id)
        );
        let res = self
            .inner
            .client
            .get(url)
            .bearer_auth(&write_token)
            .timeout(CONTROL_TIMEOUT)
            .send()
            .await
            .map_err(|e| format!("제안 조회 실패 ({e})"))?;
        if !res.status().is_success() {
            return Err(format!("제안 조회 실패 (HTTP {})", res.status().as_u16()));
        }
        let data: V = res
            .json()
            .await
            .map_err(|_| "제안 응답 JSON을 읽지 못했습니다.".to_string())?;
        let Some(rows) = data["suggestions"].as_array() else {
            return Ok(Vec::new());
        };

        let mut out = Vec::new();
        for row in rows {
            let (Some(iv), Some(ct)) = (row["iv"].as_str(), row["ciphertext"].as_str()) else {
                continue;
            };
            let Ok(pt) = decrypt_payload(iv, ct, &key) else {
                continue;
            };
            let raw_text: String = pt["text"]
                .as_str()
                .unwrap_or("")
                .chars()
                .take(2000)
                .collect();
            let text = crate::redaction::clean(&raw_text, "").trim().to_string();
            if text.is_empty() {
                continue;
            }
            let author: String = pt["author"]
                .as_str()
                .unwrap_or("뷰어")
                .chars()
                .take(40)
                .collect();
            let at = json_i64(&pt["at"])
                .or_else(|| json_i64(&row["createdAt"]))
                .unwrap_or_else(now_ms);
            out.push(json!({
                "id": row["id"].as_str().unwrap_or(""),
                "author": author,
                "text": text,
                "at": at,
            }));
        }
        Ok(out)
    }

    pub(super) async fn dismiss_suggestion(
        &self,
        share_id: &str,
        sug_id: &str,
    ) -> Result<V, String> {
        let (relay_url, room_id, write_token, _) = self.active_credentials(share_id)?;
        if !is_valid_sug_id(sug_id) {
            return Err("잘못된 제안 ID입니다.".to_string());
        }
        let url = format!(
            "{relay_url}/api/rooms/{}/suggestions/{}",
            encode_component(&room_id),
            encode_component(sug_id)
        );
        let res = self
            .inner
            .client
            .delete(url)
            .bearer_auth(&write_token)
            .timeout(CONTROL_TIMEOUT)
            .send()
            .await
            .map_err(|e| format!("제안 삭제 실패 ({e})"))?;
        if !res.status().is_success() {
            return Err(format!("제안 삭제 실패 (HTTP {})", res.status().as_u16()));
        }
        Ok(json!({ "ok": true, "id": sug_id }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        Json, Router,
        extract::{Path, State},
        http::{HeaderMap, StatusCode},
        routing::{delete, get, post},
    };
    use tokio::net::TcpListener;

    #[test]
    fn base64url_round_trip_and_invalid() {
        let samples: &[&[u8]] = &[
            b"",
            b"a",
            b"ab",
            b"abc",
            &[0xfb, 0xff, 0xfe, 0x3f, 0x3e, 0x00, 0x7f, 0x80],
        ];
        for sample in samples {
            let encoded = to_base64url(sample);
            assert!(!encoded.contains('+'));
            assert!(!encoded.contains('/'));
            assert!(!encoded.contains('='));
            assert_eq!(from_base64url(&encoded).unwrap(), *sample);
        }

        let mut key = [0u8; 32];
        for (i, b) in key.iter_mut().enumerate() {
            *b = (i * 7 + 3) as u8;
        }
        let enc = to_base64url(&key);
        assert_eq!(from_base64url(&enc).unwrap(), key);
        assert_eq!(from_base64url(&format!("{enc}==")).unwrap(), key);
        assert!(from_base64url("invalid!chars").is_err());
    }

    #[test]
    fn normalize_relay_url_valid_and_invalid() {
        assert_eq!(
            normalize_relay_url("https://relay.example.com/").unwrap(),
            "https://relay.example.com"
        );
        assert_eq!(
            normalize_relay_url("  https://relay.example.com/v1/// ").unwrap(),
            "https://relay.example.com/v1"
        );
        assert_eq!(
            normalize_relay_url("http://127.0.0.1:8787/").unwrap(),
            "http://127.0.0.1:8787"
        );
        assert_eq!(
            normalize_relay_url("http://localhost:3000/sub/").unwrap(),
            "http://localhost:3000/sub"
        );

        assert!(normalize_relay_url("http://example.com").is_err());
        assert!(normalize_relay_url("http://192.168.0.10:8080").is_err());
        assert!(normalize_relay_url("ftp://relay.example.com").is_err());
        assert!(normalize_relay_url("javascript:alert(1)").is_err());
        assert!(normalize_relay_url("").is_err());
        assert!(normalize_relay_url("not a url").is_err());
    }

    #[test]
    fn aes_gcm_round_trip_and_wrong_key_rejected() {
        let key = [0x42u8; 32];
        let wrong_key = [0x24u8; 32];
        let payload = json!({
            "version": 1,
            "title": "테스트 세션",
            "messages": [{"role": "user", "text": "hello"}],
        });

        let (iv, ct) = encrypt_payload(&payload, &key).unwrap();
        assert_eq!(STANDARD.decode(&iv).unwrap().len(), 12);
        let raw_ct = STANDARD.decode(&ct).unwrap();
        assert!(raw_ct.len() >= serde_json::to_vec(&payload).unwrap().len() + 16);

        let decoded = decrypt_payload(&iv, &ct, &key).unwrap();
        assert_eq!(decoded, payload);

        assert!(decrypt_payload(&iv, &ct, &wrong_key).is_err());

        let mut tampered = raw_ct.clone();
        tampered[0] ^= 0xff;
        assert!(decrypt_payload(&iv, &STANDARD.encode(&tampered), &key).is_err());

        assert!(decrypt_payload(&STANDARD.encode([1u8; 8]), &ct, &key).is_err());
        assert!(decrypt_payload(&iv, &STANDARD.encode([1u8; 8]), &key).is_err());
    }

    #[derive(Default)]
    struct MockRelayState {
        secret_seen: Option<String>,
        room_id: String,
        write_token: String,
        pushes: Vec<V>,
        suggestions: Vec<V>,
        dismissed: Vec<String>,
        room_deleted: bool,
    }

    async fn mock_create_room(
        State(st): State<Arc<Mutex<MockRelayState>>>,
        headers: HeaderMap,
        Json(body): Json<V>,
    ) -> (StatusCode, Json<V>) {
        let secret = headers
            .get("x-relay-secret")
            .and_then(|v| v.to_str().ok())
            .map(ToOwned::to_owned);
        let ttl_ms = body["ttlMs"].as_i64().unwrap_or(60_000);
        let mut s = st.lock().unwrap();
        s.secret_seen = secret;
        s.room_id = "room-test-01".to_string();
        s.write_token = "tok-write-xyz".to_string();
        (
            StatusCode::OK,
            Json(json!({
                "roomId": s.room_id,
                "writeToken": s.write_token,
                "expiresAt": now_ms() + ttl_ms,
            })),
        )
    }

    async fn mock_push(
        State(st): State<Arc<Mutex<MockRelayState>>>,
        Path(room_id): Path<String>,
        headers: HeaderMap,
        Json(body): Json<V>,
    ) -> StatusCode {
        let auth = headers
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        let mut s = st.lock().unwrap();
        if room_id != s.room_id || auth != format!("Bearer {}", s.write_token) {
            return StatusCode::UNAUTHORIZED;
        }
        s.pushes.push(body);
        StatusCode::OK
    }

    async fn mock_get_suggestions(
        State(st): State<Arc<Mutex<MockRelayState>>>,
        Path(room_id): Path<String>,
        headers: HeaderMap,
    ) -> (StatusCode, Json<V>) {
        let auth = headers
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        let s = st.lock().unwrap();
        if room_id != s.room_id || auth != format!("Bearer {}", s.write_token) {
            return (StatusCode::UNAUTHORIZED, Json(json!({})));
        }
        (
            StatusCode::OK,
            Json(json!({ "suggestions": s.suggestions.clone() })),
        )
    }

    async fn mock_dismiss_suggestion(
        State(st): State<Arc<Mutex<MockRelayState>>>,
        Path((room_id, sug_id)): Path<(String, String)>,
        headers: HeaderMap,
    ) -> StatusCode {
        let auth = headers
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        let mut s = st.lock().unwrap();
        if room_id != s.room_id || auth != format!("Bearer {}", s.write_token) {
            return StatusCode::UNAUTHORIZED;
        }
        s.dismissed.push(sug_id);
        StatusCode::OK
    }

    async fn mock_delete_room(
        State(st): State<Arc<Mutex<MockRelayState>>>,
        Path(room_id): Path<String>,
        headers: HeaderMap,
    ) -> StatusCode {
        let auth = headers
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        let mut s = st.lock().unwrap();
        if room_id != s.room_id || auth != format!("Bearer {}", s.write_token) {
            return StatusCode::UNAUTHORIZED;
        }
        s.room_deleted = true;
        StatusCode::OK
    }

    #[tokio::test]
    async fn mock_relay_lifecycle() {
        let state = Arc::new(Mutex::new(MockRelayState::default()));
        let app = Router::new()
            .route("/api/rooms", post(mock_create_room))
            .route("/api/rooms/{room_id}", delete(mock_delete_room))
            .route("/api/rooms/{room_id}/push", post(mock_push))
            .route("/api/rooms/{room_id}/suggestions", get(mock_get_suggestions))
            .route(
                "/api/rooms/{room_id}/suggestions/{sug_id}",
                delete(mock_dismiss_suggestion),
            )
            .with_state(Arc::clone(&state));

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base_url = format!("http://{}", listener.local_addr().unwrap());
        let server = tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });

        let dir = tempfile::tempdir().unwrap();
        let store = ShareStore::new(dir.path().join("session-shares.json"));
        let manager = RelayManager::new(store.clone(), 60_000);

        let payload = Arc::new(Mutex::new(json!({
            "version": 1,
            "messages": [{"role": "user", "text": "first"}],
            "diff": "",
        })));
        let collector_payload = Arc::clone(&payload);
        let collector: PayloadCollector = Arc::new(move || {
            let data = collector_payload.lock().unwrap().clone();
            Box::pin(async move { data })
        });

        let rec = manager
            .start_live_relay(
                "term:1".to_string(),
                format!("{base_url}/"),
                "relay-secret-123".to_string(),
                10.0,
                collector,
            )
            .await
            .unwrap();

        let share_id = rec["id"].as_str().unwrap().to_string();
        assert!(share_id.starts_with("relay-"));
        assert!(rec.get("writeToken").is_none());
        assert_eq!(rec["active"], true);
        assert_eq!(rec["kind"], "relay");
        assert_eq!(rec["seq"], 1);

        let view_url = rec["viewUrl"].as_str().unwrap();
        let key_b64 = view_url.split("#k=").nth(1).unwrap();
        let key: [u8; 32] = from_base64url(key_b64).unwrap().try_into().unwrap();

        {
            let s = state.lock().unwrap();
            assert_eq!(s.secret_seen.as_deref(), Some("relay-secret-123"));
            assert_eq!(s.pushes.len(), 1);
            assert_eq!(s.pushes[0]["seq"], 1);
            let dec = decrypt_payload(
                s.pushes[0]["iv"].as_str().unwrap(),
                s.pushes[0]["ciphertext"].as_str().unwrap(),
                &key,
            )
            .unwrap();
            assert_eq!(dec["messages"][0]["text"], "first");
        }

        // Unchanged payload skips push unless forced.
        assert_eq!(
            manager.push_one(&share_id, false).await.unwrap(),
            json!({ "unchanged": true })
        );
        assert_eq!(state.lock().unwrap().pushes.len(), 1);

        // Updated payload pushes seq 2.
        *payload.lock().unwrap() = json!({
            "version": 1,
            "messages": [{"role": "user", "text": "second"}],
            "diff": "diff --git a/x b/x",
        });
        assert_eq!(
            manager.push_one(&share_id, false).await.unwrap(),
            json!({ "ok": true, "seq": 2 })
        );
        assert_eq!(state.lock().unwrap().pushes.len(), 2);

        // Populate suggestions: one valid (with secret + long author/text), one empty, one undecryptable.
        let long_author = "가".repeat(60);
        let long_text = format!("token sk-1234567890abcdefghij {}", "a".repeat(2100));
        let (iv_ok, ct_ok) = encrypt_payload(
            &json!({ "author": long_author, "text": long_text, "at": 1_700_000_000_000i64 }),
            &key,
        )
        .unwrap();
        let (iv_empty, ct_empty) = encrypt_payload(&json!({ "text": "   " }), &key).unwrap();
        let (iv_bad, ct_bad) = encrypt_payload(&json!({ "text": "secret" }), &[0x99u8; 32]).unwrap();
        state.lock().unwrap().suggestions = vec![
            json!({ "id": "sug_0001", "iv": iv_ok, "ciphertext": ct_ok }),
            json!({ "id": "sug_0002", "iv": iv_empty, "ciphertext": ct_empty }),
            json!({ "id": "sug_0003", "iv": iv_bad, "ciphertext": ct_bad }),
        ];

        let suggestions = manager.fetch_suggestions(&share_id).await.unwrap();
        assert_eq!(suggestions.len(), 1);
        assert_eq!(suggestions[0]["id"], "sug_0001");
        assert_eq!(suggestions[0]["author"].as_str().unwrap().chars().count(), 40);
        let got_text = suggestions[0]["text"].as_str().unwrap();
        assert!(got_text.contains("[REDACTED_KEY]"));
        assert!(!got_text.contains("sk-1234567890abcdefghij"));
        assert!(got_text.chars().count() <= 2000);

        // Dismiss validates ID and calls DELETE.
        assert!(manager.dismiss_suggestion(&share_id, "bad/id").await.is_err());
        assert_eq!(
            manager.dismiss_suggestion(&share_id, "sug_0001").await.unwrap(),
            json!({ "ok": true, "id": "sug_0001" })
        );
        assert_eq!(state.lock().unwrap().dismissed, vec!["sug_0001"]);

        // Stop deletes remote room and removes from store.
        assert_eq!(
            manager.stop_live_relay(&share_id, true).await.unwrap(),
            json!({ "ok": true, "id": share_id, "revoked": true })
        );
        assert!(state.lock().unwrap().room_deleted);
        assert!(store.get(&share_id).is_none());
        assert!(manager.fetch_suggestions(&share_id).await.is_err());

        manager.stop_all();
        server.abort();
    }
}
