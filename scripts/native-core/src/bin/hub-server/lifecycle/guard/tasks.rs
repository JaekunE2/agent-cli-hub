use super::*;
fn same(v:&V,t:&V)->bool{
    v==&t["id"]||v.as_u64().is_some_and(|id|id.to_string()==t["id"])
}
fn linked(v:&V,t:&V)->bool{
    t["sessionId"].is_string()&&t["sessionId"]==v["sessionId"]||
        same(&v["termId"],t)&&(v["termStartedAt"].is_null()||v["termStartedAt"]==t["startedAt"])
}
pub(super) fn scheduled(data:&V,t:&V)->bool{
    let (Some(items),Some(runs))=(data["schedules"].as_array(),data["runs"].as_array())else{return true};
    items.iter().any(|i|i["state"]=="active"&&linked(&i["target"],t))||
        runs.iter().any(|r|matches!(text(&r["status"]),"queued"|"starting"|"running")&&(
            linked(&r["targetSnapshot"],t)||items.iter().any(|v|v["id"]==r["scheduleId"]&&linked(&v["target"],t))))
}
pub(super) fn gpu(data:&V,t:&V)->bool{
    let Some(items)=data["tickets"].as_array()else{return true};
    items.iter().any(|r|{
        let who=&r["requester"];
        let pid=&t["pid"];
        matches!(text(&r["status"]),"waiting"|"granted"|"running")&&
            (linked(r,t)||same(&who["term"],t)||t["sessionId"].is_string()&&who["session"]==t["sessionId"]||
             r["holderPids"].as_array().is_some_and(|ids|ids.contains(pid))||
             [&r["holderPid"],&r["childPid"],&who["pid"],&r["pid"]].contains(&pid))
    })
}
#[test]
fn matches_live_only(){
    let t=json!({"id":"42","pid":400,"startedAt":22});
    let mut jobs=json!({"schedules":[{"id":"k","state":"paused","target":{"termId":42}}],"runs":[]});
    assert!(!scheduled(&jobs,&t));
    jobs["runs"]=json!([{"scheduleId":"k","status":"starting"}]);
    assert!(scheduled(&jobs,&t));
    jobs["schedules"][0]["target"]["termStartedAt"]=json!(21);
    assert!(!scheduled(&jobs,&t));
    assert!(gpu(&json!({"tickets":[{"status":"waiting","requester":{"term":42}}]}),&t));
    assert!(!gpu(&json!({"tickets":[{"status":"waiting","requester":{"term":41}}]}),&t));
}
