use super::*;
fn active(p:&V,t:&V,term:&V)->bool{
    let run=&t["lastRun"];
    eligible(t)&&run["runId"]==term["projectTask"]["runId"]&&run["termId"]==term["id"]&&
        run["startedAt"]==term["startedAt"]&&t["lastSessionId"]==term["sessionId"]&&
        run["agent"]==term["agent"]&&rows(&t["timeline"]).last().is_some_and(|r|r["phase"]=="writing")&&
        ["pausedAt","archivedAt"].iter().all(|k|p[*k].as_u64().unwrap_or(0)==0)
}
pub(super) fn update(h:&Hub,term:&V)->Result<()>{
    let card=&term["projectTask"];
    let (_,before)=transaction::open()?;
    let (i,j)=record::find(&before,card)?;
    let p=&before["projects"][i];
    let t=&p["tasks"][j];
    if !active(p,t,term){return Ok(())}
    let base=isolated(p,t).ok_or(STALE)?;
    let files=changes::all(t,&base).ok_or(STALE)?;
    let alert=changes::alert(t,&base,&files);
    if alert.is_null()&&t["scopeAlert"].is_null(){let _=review::early::schedule(h,p,t,&base,&files);}
    if t["scopeAlert"]==alert||*h.stop.borrow(){return Ok(())}
    let _lock=sessions::WRITE.write().map_err(|_|IO)?;
    let (f,mut data)=transaction::open()?;
    let (i,j)=record::find(&data,card)?;
    let cur=&data["projects"][i];
    if cur["revision"]!=p["revision"]||cur["cwd"]!=p["cwd"]||cur["tasks"][j]!=*t{return Err(STALE)}
    let next=&mut data["projects"][i]["tasks"][j];
    if alert.is_null(){next.as_object_mut().ok_or(IO)?.remove("scopeAlert");}
    else{next["scopeAlert"]=alert;}
    record::save(h,f,data,i)
}
