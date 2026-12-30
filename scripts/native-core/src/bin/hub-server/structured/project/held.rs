use super::*;
mod receipt;
mod save;
pub(in crate::structured) mod live;
pub(crate) use live::discard;
pub(crate) fn list(id:&str,p:&V,t:&V)->Option<V>{
    let _w=settings::WRITE.lock().ok()?;
    let (_,doc)=disk::visible(id).ok()?;
    (doc["projectId"]==p["id"]&&doc["taskId"]==t["id"]&&doc["projectReceipt"].is_string())
        .then(||receipt::list(&doc))
}
pub(crate) fn submit(h:&Hub,b:V,free:bool)->Result<(&'static str,bool)>{
    let _w=settings::WRITE.lock().map_err(|_|IO)?;
    let id=text(&b["sessionId"]);
    let (db,mut doc)=disk::visible(id)?;
    if doc["projectId"]!=b["projectId"]||doc["taskId"]!=b["taskId"]||
        !doc["projectReceipt"].is_string(){return Err(CONFLICT)}
    if target::claude(&doc){
        if !free||b["remote"]!=false||b["direct"]["action"]!="send"{return Err(cli::DENIED)}
        cli::allow(&doc,&b["direct"],false)?;
    }else if doc["agent"]!="local"{return Err(CONFLICT)}
    if text(&b["deliveryId"]).starts_with("live-"){return live::submit(h,db,doc,b,free)}
    if receipt::id(&b).is_none(){return Err(CONFLICT)}
    let mode=text(&b["mode"]);
    if let Some(state)=receipt::check(&doc,&b,mode)?{return Ok((state,false))}
    let queued=&doc["pendingProjectReply"];
    let stored=matches!(mode,"cancel"|"release");
    if stored&&(queued["deliveryId"]!=b["deliveryId"]||queued["native"]!=true)||
        !stored&&!queued.is_null(){return Err(CONFLICT)}
    if mode=="cancel"{
        let req=doc["pendingProjectReply"].take();
        receipt::push(&mut doc,&req,"skipped");
        db.save(&doc)?;
        return Ok(("skipped",true))
    }
    if b["active"]!=true{return Err(CONFLICT)}
    if runtime::active(id)?.is_some()||!rows(&doc["queue"]).is_empty()||!rows(&doc["pendingQuestions"]).is_empty(){
        return Err(CONFLICT)
    }
    if stored&&queued["scope"]!=b["scope"]{return Err(CONFLICT)}
    let req=if stored{queued.clone()}else{
        json!({"action":"send","text":b["text"],"deliveryId":b["deliveryId"],"scope":b["scope"],
            "revision":b["revision"],"settingsRevision":b["settingsRevision"],"native":true})
    };
    followup::validate(&doc,&req)?;
    delivery::revision(&doc,&req)?;
    input::validation::settings(&doc,&req)?;
    if !free{
        if !stored{
            receipt::push(&mut doc,&req,"queued");
            doc["pendingProjectReply"]=req;
            db.save(&doc)?;
        }
        return Ok(("queued",!stored))
    }
    save::start(h,db,doc,req).map(|state|(state,true))
}
pub(crate) fn comparison(id:&str,apply:bool)->Option<String>{
    let _w=settings::WRITE.lock().ok()?;
    let (_,doc)=disk::visible(id).ok()?;
    if doc["projectReadOnly"]==true||doc["readOnly"]==true||doc["archived"]==true||
        doc["remoteRun"].is_object()||doc["remoteRun"]==true{return None}
    if apply&&(!matches!(text(&doc["status"]),"done"|"idle"|"stopped"|"failed")||
        runtime::active(id).ok()?.is_some()||!rows(&doc["queue"]).is_empty()||
        !rows(&doc["pendingQuestions"]).is_empty()||!doc["pendingProjectReply"].is_null()){return None}
    doc["cwd"].as_str().map(str::to_owned)
}
