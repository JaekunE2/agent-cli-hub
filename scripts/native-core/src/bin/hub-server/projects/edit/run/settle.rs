use super::*;
pub(crate) fn api_finished(h:&Hub,id:&str){
    if !id.starts_with("chat-"){return}
    let id=id.to_owned();
    let h=h.clone();
    spawn_blocking(move||{let _=apply(&h,&id,false);});
}
pub(super) fn apply(h:&Hub,id:&str,restarted:bool)->Result<()>{
    let activity=crate::structured::project_activity(id,&h.auth.token).ok_or(STALE)?;
    let state=text(&activity["status"]);
    if matches!(state,"working"|"stopping")||!restarted&&state=="uncertain"{return Ok(())}
    let latest=rows(&activity["messages"]).last().ok_or(STALE)?;
    let reply=if latest["role"]=="assistant"{activity["lastOutput"].as_str().unwrap_or(text(&latest["text"])).trim()}else{""};
    let waiting=state=="waiting"||activity["question"].is_object()||state=="done"&&reply.lines()
        .any(|s|["❓","HUB_NEEDS_INPUT:","HUB_NEEDS_INPUT："].into_iter().any(|p|s.trim_start().starts_with(p)));
    let success=state=="done"&&!reply.is_empty()&&!waiting;
    let _lock=sessions::WRITE.write().map_err(|_|IO)?;
    let (f,mut data)=transaction::open()?;
    let (i,j)=rows(&data["projects"]).iter().enumerate().find_map(|(i,p)|rows(&p["tasks"]).iter()
        .position(|t|t["lastRun"]["apiChatId"]==id&&t["stage"]=="doing"&&
            t["lastRun"]["endedAt"].is_null()).map(|j|(i,j))).ok_or(STALE)?;
    let t=&mut data["projects"][i]["tasks"][j];
    if waiting&&t["reviewStatus"]=="awaiting-input"{return Ok(())}
    t["reviewPaused"]=json!(!waiting&&!success);
    t["reviewStatus"]=json!(if waiting{"awaiting-input"}else if success{""}else{"error"});
    t["reviewNote"]=json!(if waiting{"작업 대화에 답변이 필요합니다."}
        else if success{""}else{"작업 대화에서 전송 결과를 확인하세요."});
    t["lastRun"]["apiState"]=json!(if waiting{"waiting"}else if success{"done"}
        else if matches!(state,"failed"|"cancelled"|"stopped"){"failed"}else{"uncertain"});
    if !waiting{
        t["lastRun"]["cancelled"]=json!(matches!(state,"cancelled"|"stopped"));
        t["lastRun"]["endedAt"]=json!(now());
        if text(&t["lastRun"]["pendingDelivery"]).starts_with("live-"){
            t["lastRun"]["pendingDelivery"]=V::Null;
            crate::structured::held::discard(id);
        }
    }
    if success{
        t["stage"]=json!("review");
        t["lastOutput"]=json!(reply);
    }
    if !reply.is_empty(){handoff::received(t);append(t,"received",false)}
    append(t,if waiting{"awaiting-input"}else if success{"review-queued"}else{"paused"},false);
    let p=data["projects"][i].clone();
    record::api_attempt(&mut data,i,j)?;
    record::save(h,f,data,i)?;
    if !restarted&&(success||waiting){auto::trigger(h.clone(),&p)}
    Ok(())
}
