use super::*;

pub(in crate::projects) fn reply_event(h:&Hub,v:&V,queued:bool)->Result<()>{
    let _guard=sessions::WRITE.write().map_err(|_|IO)?;
    let (file,mut data)=transaction::open()?;
    let (i,j)=record::find(&data,v)?;
    let t=&mut data["projects"][i]["tasks"][j];
    let r=&t["lastRun"];
    if t["stage"]!="doing"||t["reviewPaused"]==true||t["reviewStatus"]!="awaiting-input"||
        r["termId"]!=v["termId"]||r["startedAt"]!=v["startedAt"]||t["lastSessionId"]!=v["sessionId"]||
        t["nativeLaunch"].is_object()||!r["endedAt"].is_null(){return Err(STALE)}
    let phase=if queued{"reply-queued"}else{"awaiting-input"};
    if rows(&t["timeline"]).last().is_some_and(|r|r["phase"]==phase){return Ok(())}
    append(t,phase,false);
    record::save(h,file,data,i)
}
