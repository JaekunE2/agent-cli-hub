use super::*;
mod link;
mod resources;
pub(super) fn find(data:&V,c:&V)->Result<(usize,usize)>{
    let i=rows(&data["projects"]).iter().position(|v|v["id"]==c["projectId"]).ok_or(UNKNOWN)?;
    let j=rows(&data["projects"][i]["tasks"]).iter().position(|v|v["id"]==c["taskId"])
        .ok_or((StatusCode::NOT_FOUND,"작업 카드를 찾을 수 없습니다."))?;
    Ok((i,j))
}
pub(in crate::projects::edit::run) fn api_attempt(data:&mut V,i:usize,j:usize)->Result<()>{
    let p=&data["projects"][i];
    let t=&p["tasks"][j];
    let r=&t["lastRun"];
    let sid=text(&r["apiChatId"]);
    let link=&data["links"][text(&p["id"])];
    if sid.is_empty()||text(&r["apiAttemptId"]).is_empty()||!r["startedAt"].is_number()||
        link["tasks"][sid]!=t["id"]||!rows(&link["ids"]).contains(&r["apiChatId"])||
        rows(&data["hidden"]).contains(&r["apiChatId"]){return Ok(())}
    let mut row=view::pick(r,"apiAttemptId agent model startedAt endedAt apiState");
    row["sessionId"]=r["apiChatId"].clone();
    row["taskId"]=t["id"].clone();
    let id=text(&p["id"]).to_owned();
    let list=&mut data["links"][id]["attempts"];
    if list.is_null(){*list=json!([])}
    let list=list.as_array_mut().ok_or(IO)?;
    if let Some(prior)=list.iter_mut().find(|v|v["taskId"]==row["taskId"]&&v["apiAttemptId"]==row["apiAttemptId"]){
        if prior["sessionId"]==row["sessionId"]{*prior=row}
    }else{list.push(row)}
    Ok(())
}
pub(super) fn save(h:&Hub,file:sessions::disk::File,mut data:V,i:usize)->Result<()>{
    let p=&mut data["projects"][i];
    p["revision"]=json!(p["revision"].as_u64().unwrap_or(0).checked_add(1).ok_or(IO)?);
    p["updatedAt"]=json!(now().max(p["updatedAt"].as_u64().unwrap_or(0).saturating_add(1)));
    file.save(&data)?;
    store::invalidate();
    crate::events::publish(&h.bus,"projects",&json!({"projectId":data["projects"][i]["id"]}));
    crate::events::publish(&h.bus,"overview",&json!({}));
    Ok(())
}
pub(super) fn finish(h:&Hub,c:&V,v:&V)->Result<()>{
    let _lock=sessions::WRITE.write().map_err(|_|IO)?;
    let (file,mut data)=transaction::open()?;
    let (i,j)=find(&data,c)?;
    let p=&mut data["projects"][i];
    let t=&mut p["tasks"][j];
    if t["nativeLaunch"].is_null()&&t["lastRun"]["runId"]==c["runId"]&&v["id"]==t["lastRun"]["termId"]{return Ok(())}
    if t["nativeLaunch"]["runId"]!=c["runId"]{return Err(STALE)}
    let mut run=t.as_object_mut().ok_or(IO)?.remove("nativeLaunch").ok_or(STALE)?;
    if v.is_null(){file.save(&data)?;store::invalidate();return Ok(())}
    if run["termId"]!=v["id"]||run["agent"]!=v["agent"]||!v["startedAt"].is_u64(){return Err(STALE)}
    run["startedAt"]=v["startedAt"].clone();
    run["dispatchAt"]=json!(now());
    t["stage"]=json!("doing");
    t["reviewPaused"]=json!(false);
    t["reviewStatus"]=json!("");
    for k in ["checkResults","testTimes","reviewExecution"]{t.as_object_mut().ok_or(IO)?.remove(k);}
    t["termId"]=v["id"].clone();
    // A new CLI may already have bound its session while the launch was pending.
    if let Some(previous)=run.as_object_mut().ok_or(IO)?.remove("previousSessionId"){
        if t["lastSessionId"]==previous{t.as_object_mut().ok_or(IO)?.remove("lastSessionId");}
    }
    let vault=run.as_object_mut().ok_or(IO)?.remove("vault");
    if let Some(base)=run.as_object_mut().ok_or(IO)?.remove("startBase"){t["startBase"]=base}
    let bound=run["boundBeforeStart"]==true;
    t["lastRun"]=run;
    handoff::accepted(t,v["queued"]==true,bound);
    append(t,"starting",true);
    for k in ["launchBlock","dispatchWait","unconfirmedLaunch","scopeAlert","nativeActivity","nativeActivityAt"]{t.as_object_mut().ok_or(IO)?.remove(k);}
    if let Some(id)=t["lastRun"]["fileRunId"].as_str(){
        let key=id.to_owned();
        let entry=p["fileRuns"].as_array_mut().ok_or(IO)?.iter_mut()
            .find(|r|r["id"]==key&&r["taskId"]==c["taskId"]&&r["finishedAt"].is_null()).ok_or(STALE)?;
        if !entry["startedAt"].is_number(){entry["startedAt"]=v["startedAt"].clone()}
    }
    let ids=p["termIds"].as_array_mut().ok_or(IO)?;
    if !ids.contains(&v["id"]){ids.push(v["id"].clone())}
    if let Some(sid)=v["sessionId"].as_str(){link::attach(&mut data,i,j,sid)?}
    if let Some(v)=vault{resources::append(&mut data,c,v)?}
    save(h,file,data,i)
}
pub(super) use link::attach;
pub(crate) use link::bind;
