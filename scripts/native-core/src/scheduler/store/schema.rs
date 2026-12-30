use serde_json::Value as V;
use std::collections::HashSet;
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn safe(v:&V,min:u64)->bool{v.as_u64().is_some_and(|n|(min..=9007199254740991).contains(&n))}
fn dated(v:&V)->bool{chrono::DateTime::parse_from_rfc3339(text(v)).is_ok()}
pub fn valid(b:&V)->bool{
    let (Some(items),Some(runs),Some(requests))=(b["schedules"].as_array(),b["runs"].as_array(),b["manualRequests"].as_object())else{return false};
    if b["schemaVersion"]!=1||!safe(&b["seq"],0){return false}
    let mut ids=HashSet::new();
    for i in items{
        let id=text(&i["id"]);
        if id.is_empty()||!ids.insert(id)||!safe(&i["revision"],1)||!i["target"].is_object()||!i["trigger"].is_object(){return false}
        match text(&i["state"]){
            "paused"|"archived"=>{},
            "active" if i["trigger"]["kind"]=="event"=>if i.get("nextRunAt")!=Some(&V::Null){return false},
            "active" if dated(&i["nextRunAt"])=>{},
            _=>return false
        }
    }
    let mut known=HashSet::new();
    let mut slots=HashSet::new();
    let mut busy=false;
    for r in runs{
        let (id,s)=(text(&r["id"]),text(&r["scheduleId"]));
        if id.is_empty()||!known.insert(id)||!ids.contains(s)||!dated(&r["slotAt"]){return false}
        match text(&r["trigger"]){
            "timer" if slots.insert((s,text(&r["slotAt"])))=>{},
            "manual"|"event"=>{},_=>return false
        }
        match text(&r["status"]){
            "queued"|"starting"|"running"=>{},
            "succeeded"|"failed"|"skipped"|"cancelled"|"interrupted" if dated(&r["finishedAt"])=>{},
            _=>return false
        }
        if matches!(text(&r["status"]),"starting"|"running")||
            (r["status"]=="interrupted"&&r["reason"]=="WORKER_UNCERTAIN"){
            if busy{return false}
            busy=true;
        }
    }
    requests.values().all(|r|known.contains(text(&r["runId"]))&&dated(&r["expiresAt"]))
}
