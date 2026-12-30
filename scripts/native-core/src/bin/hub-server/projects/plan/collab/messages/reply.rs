use super::*;
pub(in crate::projects::plan::collab) fn respond(c:&mut Room,id:&str,b:&V,ack:bool)->Result<V>{
    let actor=c.actor(if ack{b}else{&b["from"]})?.clone();
    let mut q=rows(&c.b["messages"]).iter().find(|v|v["id"]==id&&v["kind"]=="question")
        .cloned().ok_or_else(missing)?;
    if q["to"]["sessionId"]!=actor["sessionId"]{return Err(forbidden())}
    if !threads::pending(&q)||q["replyId"].is_string()||!q["delivery"].is_object(){return Err(busy())}
    q["updatedAt"]=json!(c.at);
    if q["delivery"]["ackedAt"].as_u64().unwrap_or(0)==0{q["delivery"]["ackedAt"]=json!(c.at)}
    if ack{
        q["status"]=json!("in_progress");
        *find(&mut c.b["messages"],id)?=q.clone();
        return Ok(json!({"question":q}))
    }
    let body=clip(&b["body"],4000);
    let reject=b["resolution"]=="rejected";
    if body.is_empty()&&!reject{return Err(invalid())}
    let same=rows(&c.b["messages"]).iter().filter(|r|r["threadId"]==q["threadId"]).collect::<Vec<_>>();
    if !reject&&threads::usage(&same)+body.encode_utf16().count()>q["maxUsageChars"].as_u64().unwrap_or(24000) as usize{return Err(busy())}
    let recipient=c.actor(&q["from"])?;
    let mut r=base(c,&actor,recipient)?;
    r["kind"]=json!("reply");
    r["status"]=json!(if reject{"rejected"}else{"answered"});
    r["questionId"]=json!(id);
    if q["sessionMeeting"]==true{r["sessionMeeting"]=json!(true)}
    r["purpose"]=q["purpose"].clone();
    r["inReplyTo"]=json!(id);
    r["threadId"]=q["threadId"].clone();
    r["subject"]=json!(format!("Re: {}",text(&q["subject"])));
    r["body"]=json!(body);
    r["codeRefs"]=json!(refs(b.get("codeRefs").unwrap_or(&b["contextRefs"])));
    r["taskId"]=q["targetTaskId"].clone();
    r["targetTaskId"]=q["taskId"].clone();
    r["round"]=q["round"].clone();
    r["delivery"]["ackedAt"]=json!(c.at);
    if !reject&&q["purpose"]=="delegate"{
        if b["accept"]!=true{return Err(error(StatusCode::CONFLICT,"ACCEPT_REQUIRED","인수 여부를 지정하세요."))}
        claims::transfer(c,&q,&actor)?;
    }
    if q["purpose"]=="review"{r["stale"]=json!(q["revision"]!=c.p["revision"])}
    q["status"]=r["status"].clone();
    q["answeredAt"]=json!(c.at);
    q["replyId"]=r["id"].clone();
    *find(&mut c.b["messages"],id)?=q.clone();
    list(&mut c.b["messages"])?.push(r.clone());
    super::trigger(c,q,r)
}
