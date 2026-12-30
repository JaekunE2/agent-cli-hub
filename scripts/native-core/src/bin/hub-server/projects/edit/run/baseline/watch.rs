use super::*;
use std::sync::{Mutex as Lock,LazyLock};
type Seen=HashMap<String,(u64,u64)>;
static CANDIDATES:LazyLock<Lock<Seen>>=LazyLock::new(Default::default);
static CAP:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
fn eligible(t:&V)->bool{
    t["stage"]=="doing"&&t["reviewPaused"]!=true&&t["lastRun"]["endedAt"].is_null()&&
        t["startBase"]["commit"].is_string()&&t["writePaths"].is_array()&&!text(&t["worktreePath"]).is_empty()
}
pub(in crate::projects::edit::run) fn track(items:&V){
    let Ok(mut old)=CANDIDATES.lock()else{return};
    *old=rows(items).iter().flat_map(|p|rows(&p["tasks"])).filter(|t|eligible(t))
        .filter_map(|t|t["lastRun"]["runId"].as_str()).map(|id|(id.into(),old.get(id).copied().unwrap_or_default())).collect();
}
pub(in crate::projects::edit::run) fn updated(h:&Hub,terms:&[V]){
    let Ok(mut map)=CANDIDATES.try_lock()else{return};
    if map.is_empty(){return}
    for t in terms{
        let key=text(&t["projectTask"]["runId"]);
        let Some(entry)=map.get_mut(key)else{continue};
        let last=t["lastOutputAt"].as_u64().unwrap_or_default();
        let at=now();
        if last<=entry.0||at.saturating_sub(entry.1)<12000||!t["exited"].is_null()||t["needsInput"]==true{continue}
        let Ok(permit)=CAP.try_acquire()else{break};
        *entry=(last,at);
        let term=t.clone();
        let h=h.clone();
        spawn_blocking(move||{
            let _permit=permit;
            if !*h.stop.borrow(){let _=scan::update(&h,&term);}
        });
    }
}
mod scan;
