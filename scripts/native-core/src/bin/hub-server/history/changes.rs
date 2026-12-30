use super::{files,policy,Source};
use crate::events;
use std::{collections::HashMap,sync::{LazyLock,Mutex},time::{Duration,Instant,SystemTime}};
type Stamp=(u64,SystemTime,Option<SystemTime>);
struct Seen{src:Source,stamp:Stamp,at:Instant}
static OPEN:LazyLock<Mutex<HashMap<String,Seen>>>=LazyLock::new(Default::default);

// Remember only a recent page request, never scan the complete session catalog here.
pub(super) fn opened(src:&Source,stamp:Stamp){
    let Ok(mut map)=OPEN.lock()else{return};
    if let Some(entry)=map.get_mut(&src.id){
        if entry.src.path==src.path{
            // A second viewer reading first must not swallow a pending change.
            entry.at=Instant::now();
            return
        }
    }
    if map.len()>=32{
        if let Some(old)=map.iter().min_by_key(|(_,e)|e.at).map(|(k,_)|k.clone()){map.remove(&old);}
    }
    map.insert(src.id.clone(),Seen{src:src.clone(),stamp,at:Instant::now()});
}

pub(crate) fn pending()->bool{OPEN.try_lock().is_ok_and(|map|!map.is_empty())}
pub(crate) fn sample(bus:&events::Bus){
    let pending={
        let Ok(mut map)=OPEN.lock()else{return};
        map.retain(|_,e|e.at.elapsed()<Duration::from_secs(40));
        map.values().map(|e|(e.src.clone(),e.stamp)).collect::<Vec<_>>()
    };
    let mut changed=false;
    for (src,prior) in pending{
        let Some(stamp)=files::plain(&src.path).filter(|m|m.is_file())
            .and_then(|m|Some((m.len(),m.modified().ok()?,m.created().ok())))else{continue};
        if stamp==prior{continue}
        let Some(policy)=policy::read()else{continue};
        let Ok(mut map)=OPEN.lock()else{return};
        let Some(e)=map.get_mut(&src.id)else{continue};
        if e.src.path!=src.path||e.stamp!=prior{continue}
        if policy.hidden.contains(&src.id){map.remove(&src.id);continue}
        e.stamp=stamp;
        drop(map);
        events::publish(bus,"transcript",&serde_json::json!({"sessionId":src.id}));
        changed=true;
    }
    if changed{events::publish(bus,"recent",&serde_json::json!({}));}
}
