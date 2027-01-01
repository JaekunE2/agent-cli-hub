use super::*;
fn change(t:&mut V,v:&V)->bool{
    if v["resumed"]==true{
        if t["reviewStatus"]!="awaiting-input"{return false}
        t["reviewStatus"]=json!("");
        t["reviewNote"]=json!("");
        return true
    }
    let answer=text(&v["answer"]);
    let waiting=v["waiting"].as_str().unwrap_or_else(||reason(t,answer));
    let failure=text(&v["failed"]);
    if !waiting.is_empty(){
        if t["reviewStatus"]=="awaiting-input"&&t["reviewNote"]==waiting{return false}
        t["reviewStatus"]=json!("awaiting-input");
        t["reviewNote"]=json!(waiting);
    }else if !failure.is_empty(){
        t["reviewStatus"]=json!("error");
        t["reviewPaused"]=json!(true);
        t["reviewNote"]=json!(failure);
    }else{
        let start=answer.char_indices().rev().nth(2999).map(|v|v.0).unwrap_or(0);
        t["lastOutput"]=json!(&answer[start..]);
        t["stage"]=json!("review");
        t["reviewStatus"]=json!("");
        t["reviewNote"]=json!("");
        t["lastRun"]["endedAt"]=v["at"].clone();
    }
    true
}
pub(super) fn update(h:&Hub,term:&V,v:&V,startup:bool)->Result<()>{
    let _guard=sessions::WRITE.write().map_err(|_|IO)?;
    let (file,mut data)=transaction::open()?;
    let card=&term["projectTask"];
    let (i,j)=record::find(&data,card)?;
    let sid=text(&term["sessionId"]);
    let link=&data["links"][text(&card["projectId"])];
    if link["tasks"][sid]!=card["taskId"]||!rows(&link["ids"]).contains(&term["sessionId"]){return Err(STALE)}
    let p=&mut data["projects"][i];
    if ["pausedAt","archivedAt"].iter().any(|k|p[*k].as_u64().unwrap_or(0)>0){return Err(STALE)}
    let native=p["nativeChecks"]==true;
    let t=&mut p["tasks"][j];
    let r=&t["lastRun"];
    if t["stage"]!="doing"||t["reviewPaused"]==true||t["lastSessionId"]!=sid||r["termId"]!=term["id"]||
        r["runId"]!=card["runId"]||r["agent"]!=term["agent"]||r["startedAt"]!=term["startedAt"]||
        r["retryRequest"].is_object()||!r["endedAt"].is_null()||t["nativeLaunch"].is_object(){return Err(STALE)}
    if native{links::activity::observe(t)}
    let captured=changes::attach(t,v);
    if !change(t,v)&&!captured{return Ok(())}
    if !startup&&v["failed"].is_string(){recovery::team::record(t,term)}
    let phase=if v["resumed"]==true{"writing"}else if t["reviewPaused"]==true{"paused"}
        else if t["stage"]=="review"{"review-queued"}else{"awaiting-input"};
    if !text(&v["answer"]).trim().is_empty(){handoff::received(t);append(t,"received",false)}
    append(t,phase,false);
    let snapshot=p.clone();
    record::save(h,file,data,i)?;
    drop(_guard);
    if !startup&&v["resumed"]!=true&&v["failed"].is_null(){auto::trigger(h.clone(),&snapshot)}
    Ok(())
}
