use super::*;
pub(crate) fn ticket(t:&V,relay:bool)->V{
    let mut out=json!({});
    for k in ["id","status","gpu","asked","gpuIndex","memMB","ramMB","exclusive","createdAt",
        "position","expectedStart","phase","startedAt","endReason","backfilled","grantedAt","endedAt","estMin","exitCode","lastVramMB","fetchStatus","cleanupStatus","priority","label"]{
        if let Some(v)=t.get(k).filter(|v|!v.is_array()&&!v.is_object()){out[k]=v.clone()}
    }
    if t["lanes"].is_array(){out["lanes"]=t["lanes"].clone()}
    if !relay{
        out["canRetryFetch"]=(t["fetchStatus"]=="failed"&&t["transfer"]["onHub"]==true&&
            t["retainUntil"].as_u64().is_none_or(|at|at>crate::usage::millis() as u64)).into();
        out["retryFromHub"]=(t["transfer"]["onHub"]==true).into();
        for k in ["requester","pid","sessionId","termId"]{
            if let Some(v)=t.get(k).filter(|v|!v.is_array()&&!v.is_object()){out[k]=v.clone()}
        }
    }
    let end=out["grantedAt"].as_u64().unwrap_or(crate::usage::millis() as u64);
    if let Some(start)=out["createdAt"].as_u64(){out["waitedMs"]=end.saturating_sub(start).into()}
    if out["status"]=="granted"{
        if let (Some(at),Some(minutes))=(out["grantedAt"].as_u64(),out["estMin"].as_u64()){
            out["expectedEnd"]=at.saturating_add(minutes.saturating_mul(60000)).into();
            out["estSource"]="given".into()
        }
    }else{out["jobVramMB"]=out["lastVramMB"].clone()}
    out
}
pub(super) fn snapshot(state:&V,relay:bool)->(Vec<V>,Vec<V>,Vec<V>){
    let (mut active,mut waiting,mut history)=(vec![],vec![],vec![]);
    for t in rows(&state["tickets"]).iter().filter(|t|t["status"].is_string()){
        match text(&t["status"]){
            "granted"=>active.push(ticket(t,relay)),
            "waiting"=>waiting.push(ticket(t,relay)),
            _=>history.push(t)
        }
    }
    history.sort_by_key(|t|std::cmp::Reverse(t["endedAt"].as_u64().unwrap_or(0)));
    let past=history.into_iter().enumerate().filter(|(i,t)|*i<12||
        matches!(text(&t["fetchStatus"]),"failed"|"fetching")||
        matches!(text(&t["cleanupStatus"]),"pending"|"retained"|"cleanupFailed"))
        .map(|(_,t)|ticket(t,relay)).collect();
    (active,waiting,past)
}
