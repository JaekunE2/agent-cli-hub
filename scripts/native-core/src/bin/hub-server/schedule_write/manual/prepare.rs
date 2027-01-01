use super::*;
mod collision;
pub fn reserve(h:&Hub,id:&str,body:&V,requested:i64,terms:&[V])->Result<Plan>{
    let (mut data,version)=db::snapshot(true).ok_or(BUSY)?;
    let item=data["schedules"].as_array().ok_or(BUSY)?.iter().find(|s|s["id"]==id)
        .ok_or(("SCHEDULE_MISSING","Schedule not found"))?.clone();
    if item["state"]=="archived"{return Err(CONFLICT)}
    let key=format!("{id}:{}",body["requestId"].as_str().ok_or(BUSY)?.to_ascii_lowercase());
    let old=&data["manualRequests"][&key];
    let runs=data["runs"].as_array().ok_or(BUSY)?;
    let at=now();
    if ms(&old["expiresAt"]).is_some_and(|n|n>at){
        let r=runs.iter().find(|r|r["id"]==old["runId"]&&r["scheduleId"]==id).ok_or(CONFLICT)?;
        if r["retryOf"]!=body["retryRunId"]{return Err(CONFLICT)}
        return Ok(Plan::Replay(reply(Status::OK,r,&data["seq"])))
    }
    if item["revision"]!=body["revision"]{return Err(CONFLICT)}
    if item["held"]==true{return Err(("SCHEDULE_HELD","Release the hold before running"))}
    if view::needs_review(&item){return Err(("CAPABILITY_UNSUPPORTED","이전 예약의 지원되지 않는 설정을 먼저 확인하세요."))}
    if body["retryRunId"].is_null()&&collision::timer(&item,runs,requested,at){
        return Err(("SCHEDULE_DUE","This slot is reserved by the timer"))
    }
    if busy(runs){return Err(CONFLICT)}
    let source=if let Some(run)=body["retryRunId"].as_str(){
        let selected=db::retry::candidates(data["schedules"].as_array().ok_or(BUSY)?,runs);
        let r=*selected.get(run).filter(|r|r["scheduleId"]==id).ok_or(CONFLICT)?;
        Some(json!({"retryOf":run,"eventData":r["eventData"],"parentRunId":r["parentRunId"]}))
    }else{None};
    begin(h,&mut data,version,&item,terms,Some(key),at,at,None,source.as_ref())
}
pub fn busy(runs:&[V])->bool{
    runs.iter().any(|r|
        matches!(r["status"].as_str(),Some("running"|"starting"|"queued"))||r["reason"]=="WORKER_UNCERTAIN")
}
pub fn begin(h:&Hub,data:&mut V,version:String,item:&V,terms:&[V],key:Option<String>,at:i64,slot:i64,skip:Option<&str>,event:Option<&V>)->Result<Plan>{
    let id=&item["id"];
    let t=&item["target"];
    let app=t["appId"].is_string();
    let folder=!app&&!bound::live(t);
    if folder&&skip.is_none(){
        target::standalone(item)?;
        if !h.host.schedule_launch||key.is_none()&&item["nativeFolder"]!=true{return Err(BUSY)}
    }
    let term=bound::find(terms,t);
    if !app&&!folder&&skip.is_none()&&!schedule_term::idle(term?){return Err(CONFLICT)}
    let run=target::uuid()?;
    let stamp=iso(at).map_err(|_|BUSY)?;
    let mut row=json!({"id":run,"scheduleId":id,"scheduleRevision":item["revision"],"trigger":if key.is_some(){"manual"}else{"timer"},
        "createdAt":stamp,"startedAt":stamp,"slotAt":iso(slot).map_err(|_|BUSY)?,"status":"starting","sessionId":t["sessionId"],
        "nativeDelivery":true,"targetSnapshot":t,"timeoutSec":item["timeoutSec"]});
    if folder{row["nativeFolder"]=true.into()}
    if key.is_some(){
        if let Some(source)=event{row["retryOf"]=source["retryOf"].clone()}
    }
    let mut failure=None;
    if let Some(range)=event.filter(|v|v["missedFromAt"].is_string()){
        row["missedFromAt"]=range["missedFromAt"].clone();
        row["missedThroughAt"]=range["missedThroughAt"].clone();
    }
    let request=if skip.is_some(){Ok(String::new())}else if app{
        super::app::prepare(item,&mut row,event)
    }else{
        let check=if folder{target::check_folder(t).and_then(|_|target::runner(t))}else{Ok(())};
        check.and_then(|_|super::event_prompt::build(item,&mut row,event))
    };
    let prompt=match request{
        Ok(text)=>Some(text),
        Err((code,_)) if key.is_none()=>{failure=Some(code);None},
        Err(e)=>return Err(e)
    };
    data["runs"].as_array_mut().ok_or(BUSY)?.insert(0,row);
    if prompt.is_none(){
        let r=&mut data["runs"][0];
        r["status"]=json!(if failure==Some("PROJECT_PAUSED"){"skipped"}else{"failed"});r["reason"]=json!(failure);
        r["startedAt"]=V::Null;r["finishedAt"]=json!(stamp);
    }else if let Some(reason)=skip{
        let r=&mut data["runs"][0];r["status"]=json!("skipped");r["reason"]=json!(reason);r["startedAt"]=V::Null;r["finishedAt"]=json!(stamp);
    }
    if let Some(key)=key{data["manualRequests"][key]=json!({"runId":run,"expiresAt":iso(at+86400000).map_err(|_|BUSY)?});}
    trim::trim(data,at)?;
    edit::persist(h,data,version,item,vec![json!(run)])?;
    if skip.is_some()||prompt.is_none(){return Ok(Plan::Replay(reply(Status::OK,&data["runs"][0],&data["seq"])))}
    if app{return Ok(Plan::App(item.clone(),run))}
    if folder{return Ok(Plan::Start(item.clone(),run,prompt.ok_or(BUSY)?,at))}
    let term=term?;
    Ok(Plan::Send(json!({"runId":run,"target":t,"lastInputAt":term["lastInputAt"],"prompt":prompt})))
}
