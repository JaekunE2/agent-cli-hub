use super::*;
use std::{sync::Arc,time::{Instant,Duration}};
use crate::schedule::storage::digest;
type Cached=Vec<(String,Arc<V>)>;
static STATE:Mutex<Option<(Instant,Cached)>>=Mutex::new(None);

// Reuse the dashboard sample. No profile lookup or switching on a planning request.
pub(crate) fn observe_swap(items:&[V]){
    let parsed=items.iter().take(128).filter_map(|r|{
        let id=r["id"].as_str()?.strip_prefix("agyswap:")?;
        if id.is_empty(){return None}
        let groups=list(&r["groups"]).iter().take(64)
            .map(|g|view::pick(g,"name models fiveH weekly")).collect::<Vec<_>>();
        Some((digest(id.as_bytes()),Arc::new(json!({"groups":groups}))))
    }).collect();
    if let Ok(mut state)=STATE.lock(){*state=Some((Instant::now(),parsed));}
}
pub(super) fn get(id:&str)->Option<Arc<V>>{
    let key=digest(id.strip_prefix("agyswap:")?.as_bytes());
    let cache=STATE.lock().ok()?;
    let (stamp,items)=cache.as_ref()?;
    if stamp.elapsed()>=Duration::from_secs(300){return None}
    items.iter().find(|r|r.0==key).map(|r|r.1.clone())
}
#[cfg(test)]
#[test]
fn quota_matches_only_named_cached_models_and_drops_stale_accounts(){
    let id="agyswap:a@example.test";
    observe_swap(&[json!({"id":id,"groups":[{"name":"Gemini","fiveH":44,"weekly":73},
        {"name":"3P","weekly":100}],"email":"ignored"})]);
    let mut choices=vec!["gemini-next@low".to_string(),"claude-next@high".to_string(),"unknown@low".to_string()];
    assert_eq!(constrain("agy",id,&mut choices),json!({"gemini-next":27}));
    assert_eq!(choices,["gemini-next@low","unknown@low"]);
    assert!(!get(id).unwrap().to_string().contains("example.test"));
    assert!(get("agyswap:b@example.test").is_none());
    STATE.lock().unwrap().as_mut().unwrap().0-=Duration::from_secs(301);
    assert!(get(id).is_none());
    observe_swap(&[]);
}
