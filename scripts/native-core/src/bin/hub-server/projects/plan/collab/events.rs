use super::*;
mod delivery;
pub(super) use delivery::trigger;
fn kind(v:&V)->Result<&str>{
    let kind=text(&v["eventType"]);
    matches!(kind,"turn_finished"|"verification_passed"|"verification_failed"|"review_approved"|
        "review_rejected"|"question_answered").then_some(kind).ok_or_else(invalid)
}
pub(super) fn watch(c:&mut Room,v:&V)->Result<V>{
    let who=c.actor(v.get("subscriber").unwrap_or(v))?;
    let task=text(&v["targetTaskId"]);
    if !task.is_empty(){c.task(task)?;}
    let revision=if v["nextEvent"]==true{V::Null}else{v.get("targetRevision").unwrap_or(&c.p["revision"]).clone()};
    if !revision.is_null()&&revision.as_u64().unwrap_or(0)==0{return Err(invalid())}
    let sub=json!({"id":uid()?,"projectId":c.p["id"],"subscriberSessionId":who["sessionId"],
        "subscriberAgent":who["agent"],"eventType":kind(v)?,"targetTaskId":task,
        "targetQuestionId":clip(&v["targetQuestionId"],120),"targetRevision":revision,"status":"active","createdAt":c.at});
    list(&mut c.b["subscriptions"])?.push(sub.clone());
    Ok(json!({"subscription":sub}))
}
pub(super) fn cancel(c:&mut Room,id:&str)->Result<V>{
    let sub=find(&mut c.b["subscriptions"],id)?;
    sub["status"]=json!("cancelled");
    sub["cancelledAt"]=json!(c.at);
    Ok(json!({"subscription":sub}))
}
pub(super) fn send(c:&mut Room,v:&V)->Result<V>{
    let name=kind(v)?;
    let task=text(&v["taskId"]);
    if !task.is_empty(){c.task(task)?;}
    let revision=c.p["revision"].as_u64().unwrap_or(1);
    if v.get("currentRevision").is_some_and(|r|r!=revision){return Err(busy())}
    let target=v.get("targetRevision").unwrap_or(&c.p["revision"]).as_u64().filter(|n|*n>0).ok_or_else(invalid)?;
    let stale=target!=revision;
    let mut event=json!({"id":uid()?,"projectId":c.p["id"],"eventType":name,"taskId":task,
        "questionId":clip(&v["questionId"],120),"currentRevision":revision,"targetRevision":target,
        "payload":view::pick(&v["payload"],"summary text status result message"),"at":c.at,"stale":stale});
    let deny=stale&&matches!(name,"verification_passed"|"review_approved");
    if deny{event["rejectedForStaleVersion"]=json!(true)}
    list(&mut c.b["events"])?.push(event.clone());
    if deny{return Ok(json!({"staleDenied":true}))}
    let triggered=trigger(c,&event)?;
    Ok(json!({"event":event,"triggeredSubscriptions":triggered}))
}
