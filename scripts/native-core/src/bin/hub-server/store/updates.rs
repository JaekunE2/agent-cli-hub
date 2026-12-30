use super::*;
use std::sync::{Arc, Mutex, Weak};
use tokio::sync::OnceCell;

mod latest;
mod scan;
mod state;
mod automatic;
mod timer;
pub use timer::start;
pub(super) use state::eligible;
const FILE: &str = "app-updates.json";

fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub async fn list(h: HeaderMap, Query(q): Query<Params>) -> Reply {
    local(&h)?;
    if q.contains_key("check") { return shared().await; }
    let store = disk::load().await?;
    let data = disk::get(FILE).await?;
    Ok(Json(state::view(&store, &data)))
}

pub async fn policy(h: HeaderMap, Json(b): Json<V>) -> Reply {
    local(&h)?;
    let store = disk::load().await?;
    let id = text(&b["id"]).to_owned();
    if !state::installed(&store).any(|app| app["id"] == id) {
        return Err(fail(Code::NOT_FOUND, "스토어에서 설치한 앱이 아닙니다."));
    }
    if b.get("policy").is_some_and(|v| !matches!(text(v), "ask" | "auto" | "off")) {
        return Err(fail(Code::BAD_REQUEST, "policy: ask | auto | off"));
    }
    if b.get("skip").is_some_and(|v| !v.is_boolean()) {
        return Err(fail(Code::BAD_REQUEST, "건너뛰기 설정을 확인하세요."));
    }
    let data = disk::update(FILE, move |v| {
        let a = state::entry(v, &id)?;
        if let Some(p) = b.get("policy") { a["policy"] = p.clone(); }
        if let Some(skip) = b["skip"].as_bool() {
            a["skip"] = if skip { a["available"]["digest"].clone() } else { V::Null };
        }
        state::clear(a);
        Ok(())
    }).await?;
    Ok(Json(state::view(&store, &data)))
}

pub async fn check(h: HeaderMap) -> Reply {
    local(&h)?;
    shared().await
}

// Concurrent callers share just this scan. The next explicit check always starts fresh.
async fn shared() -> Reply {
    static ACTIVE: Mutex<Weak<OnceCell<Reply>>> = Mutex::new(Weak::new());
    let scan = {
        let mut active = ACTIVE.lock().map_err(|_| unavailable())?;
        active.upgrade().unwrap_or_else(|| {
            let cell = Arc::new(OnceCell::new());
            *active = Arc::downgrade(&cell);
            cell
        })
    };
    scan.get_or_init(scan::run).await.clone()
}
