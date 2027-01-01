use super::*;
pub(in crate::projects::plan::collab) fn ask(c:&mut Room,b:&V)->Result<V>{
    let from=c.actor(&b["from"])?;
    let to=c.actor(&b["to"])?;
    if !text(&b["expectedRecipientSessionId"]).is_empty()&&b["expectedRecipientSessionId"]!=to["sessionId"]{
        return Err(error(StatusCode::CONFLICT,"SESSION_REPLACED","수신 세션을 다시 확인하세요."))
    }
    if to["sessionId"]==from["sessionId"]{return Err(invalid())}
    let mut msg=base(c,from,to)?;
    msg["questionId"]=msg["id"].clone();
    msg["kind"]=json!("question");
    for (k,actor) in [("taskId",from),("targetTaskId",to)]{
        let name=text(&b[k]);
        if !name.is_empty(){c.task(name)?;msg[k]=json!(name)}
        else{msg[k]=actor["taskId"].clone()}
    }
    let subject=clip(&b["subject"],160);
    let body=clip(&b["body"],4000);
    if body.is_empty(){return Err(invalid())}
    msg["purpose"]=json!(match text(&b["purpose"]){p@("delegate"|"review")=>p,_=>"question"});
    msg["subject"]=json!(if subject.is_empty(){"프로젝트 협업 질문"}else{&subject});
    msg["body"]=json!(body);
    msg["inReplyTo"]=json!(clip(&b["inReplyTo"],120));
    msg["contextRefs"]=json!(refs(&b["contextRefs"]));
    let key=clip(&b["idempotencyKey"],128);
    let alias=format!("{}:{key}",text(&from["sessionId"]));
    let stamp=limits::stamp(b,&msg);
    if !key.is_empty(){
        if let Some(old)=limits::old(c,&alias,&stamp,&msg,b)?{return Ok(old)}
    }
    if msg["purpose"]=="delegate"{
        let owner=&c.b["claims"][text(&msg["taskId"])];
        if owner["sessionId"]!=from["sessionId"]{return Err(forbidden())}
        if rows(&c.b["claimHistory"]).iter().rev().find(|e|e["taskId"]==msg["taskId"])
            .is_some_and(|e|e["action"]=="transfer"&&e["id"]==owner["id"]){
            return Err(error(StatusCode::CONFLICT,"RECURSIVE_DELEGATION","인수한 작업은 다시 위임할 수 없습니다. 담당을 먼저 반납하세요."))
        }
        board::handoff(c.task(text(&msg["taskId"]))?,&msg)?;
        msg["projectRevision"]=c.p["revision"].clone();
        msg["claimId"]=owner.get("id").unwrap_or(&owner["claimedAt"]).clone();
    }
    if msg["purpose"]=="review"{msg["revision"]=c.p["revision"].clone()}
    limits::apply(c,b,&mut msg,to["capabilities"]["autoDeliver"]==false)?;
    if !key.is_empty(){c.b["idempotency"][alias]=json!({"messageId":msg["id"],"digest":stamp,"native":true})}
    list(&mut c.b["messages"])?.push(msg.clone());
    Ok(json!({"message":msg,"deduplicated":false}))
}
