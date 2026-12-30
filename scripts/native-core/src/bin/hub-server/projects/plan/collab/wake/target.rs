use super::*;
pub(super) fn safe(s:&str)->bool{
    !s.is_empty()&&s.len()<=120&&s.bytes().all(|ch|ch.is_ascii_alphanumeric()||b"-_.:".contains(&ch))
}
pub(super) fn row(c:&Room,t:&V)->Option<V>{
    if ["pausedAt","archivedAt"].iter().any(|k|c.p[*k].as_u64().unwrap_or(0)>0)||
        t["projectTask"]["projectId"]!=c.p["id"]||!t["exited"].is_null()||t["projectMerge"]==true||
        !safe(text(&c.p["id"]))||!safe(text(&t["sessionId"]))||!matches!(text(&t["agent"]),"claude"|"codex"|"agy"){return None}
    let task=c.task(text(&t["projectTask"]["taskId"])).ok()?;
    let run=&task["lastRun"];
    if task["stage"]!="doing"||task["reviewPaused"]==true||run["termId"]!=t["id"]||
        !run["runId"].is_string()||run["runId"]!=t["projectTask"]["runId"]||run["startedAt"]!=t["startedAt"]||
        task["lastSessionId"]!=t["sessionId"]||run["agent"]!=t["agent"]||
        !c.people.iter().any(|r|r["sessionId"]==t["sessionId"]&&r["taskId"]==task["id"]){return None}
    Some(json!({"sessionId":t["sessionId"],"taskId":task["id"],"termId":t["id"],"agent":t["agent"],
        "startedAt":t["startedAt"],"title":task["title"]}))
}
pub(in crate::projects::plan::collab) fn rows_for(c:&Room)->Vec<V>{
    c.terms.iter().filter_map(|t|row(c,t)).map(|mut r|{
        let p=policy(c,&r);
        r["enabled"]=json!(p.is_some());
        r["state"]=json!(p.map(|v|receipt::state(&v)).unwrap_or(""));
        r
    }).collect()
}
pub(super) fn lookup(c:&Room,b:&V)->Result<V>{
    rows_for(c).into_iter().find(|r|["sessionId","taskId","termId"].iter().all(|k|r[*k]==b[*k]))
        .ok_or_else(busy)
}
pub(in crate::projects::plan::collab) fn meet(c:&mut Room,b:&V)->Result<V>{
    let [a,z]=rows(&b["sessions"])else{return Err(invalid())};
    let from=lookup(c,a)?;
    let to=lookup(c,z)?;
    if from["sessionId"]==to["sessionId"]{return Err(invalid())}
    if [&from,&to].iter().any(|r|r["enabled"]!=true||matches!(text(&r["state"]),"확인 필요"|"수신 한도 도달")){return Err(busy())}
    let v=json!({"from":from,"to":to,"body":clip(&b["topic"],2400),"subject":"세션 회의"});
    let out=messages::ask(c,&v)?;
    let row=list(&mut c.b["messages"])?.last_mut().ok_or_else(storage)?;
    row["sessionMeeting"]=json!(true);
    Ok(json!({"queued":true,"status":out["message"]["status"]}))
}
