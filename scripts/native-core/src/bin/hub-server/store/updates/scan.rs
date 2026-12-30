use super::*;
use futures_util::{stream, StreamExt};
use std::collections::HashSet;

type Found = HashMap<String, Option<(String,String)>>;
fn sources(store: &V) -> HashMap<&str,&V> {
    state::installed(store).map(|a| (text(&a["id"]), &a["storeSource"])).collect()
}

async fn lookup(store: &V) -> (Found,HashMap<String,V>) {
    let keys: HashSet<_> = sources(store).into_values().map(|src| text(&src["key"]))
        .filter(|s| !s.starts_with("local:")).collect();
    if keys.is_empty() { return Default::default(); }
    let Ok(body) = catalog::get(store).await else { return Default::default() };
    let entries: Vec<_> = rows(&body["entries"]).iter()
        .filter(|e| keys.contains(text(&e["key"]))).cloned().collect();
    let found:Found=stream::iter(entries.clone().into_iter().map(latest::fetch)).buffer_unordered(4).collect().await;
    let verified=entries.into_iter().filter_map(|e|{
        let key=text(&e["key"]).to_owned();
        found.get(&key)?.as_ref()?;
        Some((key,e))
    }).collect();
    (found,verified)
}

pub(super) async fn run() -> Reply {
    let store = disk::load().await?;
    let (found,verified) = lookup(&store).await;
    let fresh = disk::load().await?;
    if sources(&store) != sources(&fresh) || store["sources"] != fresh["sources"] {
        return Err(fail(Code::CONFLICT, "앱 또는 저장소가 변경되었습니다. 다시 확인하세요."));
    }
    let data = disk::update(FILE, move |v| {
        let at = now();
        let mine = sources(&store);
        v["apps"].as_object_mut().ok_or_else(unavailable)?.retain(|id,_| mine.contains_key(id.as_str()));
        let mut failed = false;
        for (id, src) in mine {
            let key = text(&src["key"]);
            if key.starts_with("local:") { continue; }
            let a = state::entry(v,id)?;
            let prior = &a["available"];
            let same = prior["key"] == key;
            if let Some(Some((digest, version))) = found.get(key) {
                a["available"] = if src["digest"] == *digest { V::Null } else {
                    let old = prior["foundAt"].as_str().filter(|_| same && prior["digest"] == *digest);
                    json!({"version":version,"digest":digest,"from":text(&src["version"]),"key":key,
                        "foundAt":old.unwrap_or(&at)})
                };
            } else {
                failed = true;
                if !same || prior["digest"] == src["digest"] { a["available"] = V::Null; }
            }
            state::clear(a);
        }
        v["checkedAt"] = json!(at);
        v["error"] = if failed { json!("일부 앱의 최신 버전을 확인하지 못했습니다. 이전 정보를 유지합니다.") }
            else { V::Null };
        Ok(())
    }).await?;
    automatic::run(fresh,data,verified).await
}
