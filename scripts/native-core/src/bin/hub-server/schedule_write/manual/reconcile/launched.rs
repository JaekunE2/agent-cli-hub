use super::*;
pub(super) fn observe(row:&V,terms:&[V])->Option<V>{
    let [t]=terms else{return Some(V::Null)};
    let m=&t["meta"];
    if m["scheduleRunId"]!=row["id"]||m["agent"]!=row["targetSnapshot"]["cli"]||
        ["termId","termStartedAt","termPid","sessionId"].iter()
            .zip([&t["id"],&t["startedAt"],&t["pid"],&m["sessionId"]])
            .any(|(k,v)|!row[*k].is_null()&&row[*k]!=*v){return Some(V::Null)}
    if t["queued"]==true&&t["exited"].is_null()&&!outcome::expired(row){return None}
    let r=&m["scheduleReceipt"];
    if r["runId"]==row["id"]&&matches!(r["state"].as_str(),Some("expired"|"skipped")){
        return Some(json!({"aborted":true}))
    }
    let mut e=outcome::observe(row,Some(t))?;
    if e.is_object(){
        e["termId"]=t["id"].clone();
        e["termStartedAt"]=t["startedAt"].clone();
        e["termPid"]=t["pid"].clone();
        e["sessionId"]=m["sessionId"].clone();
    }
    Some(e)
}

pub(super) fn apply(row:&mut V,event:&V)->Result<bool>{
    let started=event["spawned"]==true;
    if started&&row["status"]!="starting"{return Ok(false)}
    for k in ["termId","termStartedAt","termPid","sessionId"]{
        if !event[k].is_null(){row[k]=event[k].clone()}
    }
    if started{return Ok(true)}
    outcome::apply(row,event)
}

