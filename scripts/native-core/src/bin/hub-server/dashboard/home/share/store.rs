use serde_json::{json, Value as V};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

const MAX_SHARES: usize = 100;
static CONFIG_LOCK: Mutex<()> = Mutex::new(());

#[derive(Clone, Default)]
pub(super) struct ShareConfig {
    pub relay_url: String,
    pub relay_secret: String,
}

fn write_json_atomic(path: &Path, value: &V) -> Result<(), String> {
    if path.as_os_str().is_empty() {
        return Ok(());
    }
    let parent = match path.parent() {
        Some(p) if !p.as_os_str().is_empty() => p,
        _ => Path::new("."),
    };
    fs::create_dir_all(parent).map_err(|e| format!("디렉터리 생성 실패: {e}"))?;
    let bytes =
        serde_json::to_vec_pretty(value).map_err(|e| format!("JSON 직렬화 실패: {e}"))?;
    let mut tmp = tempfile::NamedTempFile::new_in(parent)
        .map_err(|e| format!("임시 파일 생성 실패: {e}"))?;
    tmp.write_all(&bytes)
        .map_err(|e| format!("임시 파일 쓰기 실패: {e}"))?;
    tmp.as_file()
        .sync_all()
        .map_err(|e| format!("파일 동기화 실패: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(tmp.path(), fs::Permissions::from_mode(0o600));
    }
    tmp.persist(path)
        .map_err(|e| format!("파일 저장 실패: {}", e.error))?;
    Ok(())
}

pub(super) fn load_config(path: &Path) -> ShareConfig {
    if path.as_os_str().is_empty() {
        return ShareConfig::default();
    }
    let Ok(raw) = fs::read_to_string(path) else {
        return ShareConfig::default();
    };
    let Ok(parsed) = serde_json::from_str::<V>(&raw) else {
        return ShareConfig::default();
    };
    ShareConfig {
        relay_url: parsed
            .get("relayUrl")
            .and_then(V::as_str)
            .unwrap_or("")
            .to_string(),
        relay_secret: parsed
            .get("relaySecret")
            .and_then(V::as_str)
            .unwrap_or("")
            .to_string(),
    }
}

pub(super) fn save_config(
    path: &Path,
    relay_url: Option<&str>,
    relay_secret: Option<&str>,
) -> Result<ShareConfig, String> {
    let _guard = CONFIG_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut cur = load_config(path);
    if let Some(url) = relay_url {
        let trimmed = url.trim();
        cur.relay_url = if trimmed.is_empty() {
            String::new()
        } else {
            super::relay::normalize_relay_url(trimmed)?
        };
    }
    if let Some(secret) = relay_secret {
        cur.relay_secret = secret.to_string();
    }
    let doc = json!({
        "relayUrl": cur.relay_url,
        "relaySecret": cur.relay_secret,
    });
    write_json_atomic(path, &doc)?;
    Ok(cur)
}

#[derive(Clone)]
pub(super) struct ShareStore {
    path: PathBuf,
    lock: Arc<Mutex<()>>,
}

impl ShareStore {
    pub(super) fn new(path: PathBuf) -> Self {
        Self {
            path,
            lock: Arc::new(Mutex::new(())),
        }
    }

    fn load_shares(&self) -> Vec<V> {
        if self.path.as_os_str().is_empty() {
            return Vec::new();
        }
        let Ok(raw) = fs::read_to_string(&self.path) else {
            return Vec::new();
        };
        let Ok(parsed) = serde_json::from_str::<V>(&raw) else {
            return Vec::new();
        };
        parsed
            .get("shares")
            .and_then(V::as_array)
            .cloned()
            .unwrap_or_default()
    }

    fn save_shares(&self, shares: Vec<V>) {
        let doc = json!({ "shares": shares });
        let _ = write_json_atomic(&self.path, &doc);
    }

    pub(super) fn list(&self, session_key: &str) -> Vec<V> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let all = self.load_shares();
        if session_key.is_empty() {
            all
        } else {
            all.into_iter()
                .filter(|s| s.get("sessionKey").and_then(V::as_str) == Some(session_key))
                .collect()
        }
    }

    pub(super) fn get(&self, share_id: &str) -> Option<V> {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        self.load_shares()
            .into_iter()
            .find(|s| s.get("id").and_then(V::as_str) == Some(share_id))
    }

    pub(super) fn upsert(&self, record: V) -> V {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let existing = self.load_shares();
        let rec_id = record.get("id").and_then(V::as_str);
        let mut next = Vec::with_capacity(MAX_SHARES);
        next.push(record.clone());
        for item in existing {
            if next.len() >= MAX_SHARES {
                break;
            }
            if let Some(id) = rec_id {
                if item.get("id").and_then(V::as_str) == Some(id) {
                    continue;
                }
            }
            next.push(item);
        }
        self.save_shares(next);
        record
    }

    pub(super) fn remove(&self, share_id: &str) -> bool {
        let _guard = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut shares = self.load_shares();
        let before = shares.len();
        shares.retain(|s| s.get("id").and_then(V::as_str) != Some(share_id));
        let changed = shares.len() != before;
        if changed {
            self.save_shares(shares);
        }
        changed
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn store_upsert_list_get_remove() {
        let dir = tempfile::tempdir().unwrap();
        let store = ShareStore::new(dir.path().join("nested").join("shares.json"));

        assert!(store.list("").is_empty());
        assert!(store.get("a").is_none());

        store.upsert(json!({ "id": "a", "sessionKey": "term:1", "title": "first" }));
        store.upsert(json!({ "id": "b", "sessionKey": "term:2", "title": "second" }));
        store.upsert(json!({ "id": "a", "sessionKey": "term:1", "title": "first-updated" }));

        let all = store.list("");
        assert_eq!(all.len(), 2);
        assert_eq!(all[0]["id"], "a");
        assert_eq!(all[0]["title"], "first-updated");
        assert_eq!(all[1]["id"], "b");

        let only_t2 = store.list("term:2");
        assert_eq!(only_t2.len(), 1);
        assert_eq!(only_t2[0]["id"], "b");

        assert_eq!(store.get("a").unwrap()["title"], "first-updated");
        assert!(store.remove("a"));
        assert!(!store.remove("a"));
        assert!(store.get("a").is_none());
        assert_eq!(store.list("").len(), 1);
    }

    #[test]
    fn store_caps_at_100_entries() {
        let dir = tempfile::tempdir().unwrap();
        let store = ShareStore::new(dir.path().join("shares.json"));

        for i in 0..105 {
            store.upsert(json!({ "id": format!("s-{i}"), "sessionKey": "term:1" }));
        }

        let all = store.list("");
        assert_eq!(all.len(), 100);
        assert_eq!(all[0]["id"], "s-104");
        assert_eq!(all[99]["id"], "s-5");
        assert!(store.get("s-0").is_none());
        assert!(store.get("s-4").is_none());
        assert!(store.get("s-5").is_some());
    }

    #[test]
    fn config_load_and_save_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("share-config.json");

        let def = load_config(&path);
        assert!(def.relay_url.is_empty());
        assert!(def.relay_secret.is_empty());

        let saved = save_config(&path, Some("https://relay.example.com/"), Some("my-secret"))
            .unwrap();
        assert_eq!(saved.relay_url, "https://relay.example.com");
        assert_eq!(saved.relay_secret, "my-secret");

        let kept = save_config(&path, None, Some("next-secret")).unwrap();
        assert_eq!(kept.relay_url, "https://relay.example.com");
        assert_eq!(kept.relay_secret, "next-secret");

        let cleared = save_config(&path, Some("   "), None).unwrap();
        assert!(cleared.relay_url.is_empty());
        assert_eq!(cleared.relay_secret, "next-secret");
    }
}
