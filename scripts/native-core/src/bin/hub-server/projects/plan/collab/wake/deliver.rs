use super::*;
mod send;
pub(in crate::projects::plan::collab) use send::start;
pub(super) fn eligible(m:&V,r:&V,s:&V)->bool{
    let at=m["createdAt"].as_u64().unwrap_or(0);
    let since=s["since"].as_u64().unwrap_or(u64::MAX);
    (at>since||m["sessionMeeting"]==true&&at==since)&&target::safe(text(&m["id"]))&&
        m["to"]["sessionId"]==r["sessionId"]&&m["from"]["sessionId"]!=r["sessionId"]&&
        (text(&m["to"]["taskId"]).is_empty()||m["to"]["taskId"]==r["taskId"])&&
        m["purpose"]!="delegate"&&m["stale"]!=true&&
        (m["kind"]=="question"&&m["status"]=="delivered"||m["kind"]=="reply"&&m["status"]=="answered")
}
pub(super) fn ready(c:&Room,row:&V)->bool{
    c.terms.iter().any(|t|t["id"]==row["termId"]&&t["startedAt"]==row["startedAt"]&&
        t["sessionId"]==row["sessionId"]&&t["status"]=="idle"&&t["turnActive"]!=true&&
        t["restoring"]!=true&&t["needsInput"]!=true&&text(&t["startupBlock"]).is_empty()&&
        t["dispatchPending"]!=true&&t["startupHandling"]!=true&&t["hibernation"]!=true&&
        t["queuedChatCount"].as_u64().unwrap_or(0)==0&&
        t["lastInputAt"].as_u64().unwrap_or(0).saturating_add(3000)<=c.at)
}
pub(in crate::projects::plan::collab) fn pick(c:&mut Room)->Result<V>{
    let mut wait=false;
    for row in target::rows_for(c){
        let Some(sub)=policy(c,&row)else{continue};
        if sub["pending"]==true||rows(&sub["done"]).len()>=8{continue}
        let Some(m)=rows(&c.b["messages"]).iter().find(|m|
            !rows(&sub["done"]).contains(&m["id"])&&eligible(m,&row,&sub))else{continue};
        if !ready(c,&row)||sub["lastSent"].as_u64().unwrap_or(0).saturating_add(6000)>c.at{
            wait=true;continue
        }
        let m=view::pick(m,"id questionId kind sessionMeeting");
        receipt::reserve(c,&row,&m["id"])?;
        return Ok(json!({"row":row,"message":m}))
    }
    Ok(json!({"wait":wait}))
}
