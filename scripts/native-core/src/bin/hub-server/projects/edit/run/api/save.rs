use super::*;
pub(in crate::projects::edit::run) fn recover(h:&Hub,c:&V)->Result<V>{finish(h,c,None,false)}
pub(super) fn finish(h:&Hub,c:&V,stored:Option<V>,cancelled:bool)->Result<V>{
    let stored_on_restart=stored.is_none()&&!cancelled;
    let id=stored.or_else(||{
        if cancelled{return None}
        crate::structured::project_receipt(c).map(|v|v["id"].clone())
    });
    let _lock=sessions::WRITE.write().map_err(|_|IO)?;
    let (file,mut data)=transaction::open()?;
    let (i,j)=record::find(&data,c)?;
    let t=&mut data["projects"][i]["tasks"][j];
    if t["nativeLaunch"]["apiAttemptId"]!=c["deliveryId"]||!c["deliveryId"].is_string(){return Err(STALE)}
    let mut run=t.as_object_mut().ok_or(IO)?.remove("nativeLaunch").ok_or(STALE)?;
    let Some(id)=id.filter(|s|!text(s).is_empty())else{
        if !cancelled{
            t["unconfirmedLaunch"]=run;
            t["launchBlock"]=json!({"at":now(),"agent":t["unconfirmedLaunch"]["agent"],"source":"task",
                "message":"작업 대화의 접수 여부를 확인한 뒤 다시 시작하세요."});
        }
        record::save(h,file,data,i)?;
        return Ok(V::Null)
    };
    run["apiChatId"]=id.clone();
    run["apiState"]=json!("started");
    run["startedAt"]=run["at"].clone();
    run["dispatchAt"]=json!(now());
    t["termId"]=json!("");
    t["stage"]=json!("doing");
    t["reviewStatus"]=json!("");
    for k in ["checkResults","testTimes","reviewExecution"]{t.as_object_mut().ok_or(IO)?.remove(k);}
    t["reviewPaused"]=json!(false);
    t["lastRun"]=run;
    handoff::accepted(t,true,!stored_on_restart);
    for k in ["unconfirmedLaunch","dispatchWait","launchBlock"]{t.as_object_mut().ok_or(IO)?.remove(k);}
    record::attach(&mut data,i,j,text(&id))?;
    record::api_attempt(&mut data,i,j)?;
    record::save(h,file,data,i)?;
    drop(_lock);
    // An immediately completed answer may have arrived before the project link was durable.
    if stored_on_restart{let _=settle::apply(h,text(&id),true);}
    else{api_finished(h,text(&id));}
    Ok(json!({"id":id,"apiChatId":id}))
}
