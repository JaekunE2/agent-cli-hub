use super::*;
mod launch;
pub(super) fn info(t:&V)->V{
    json!({"id":t["id"],"agent":t["agent"],"title":t["title"],"sessionId":t["sessionId"],"startedAt":t["startedAt"]})
}
pub(super) fn submit(h:&Hub,t:&V,message:&str,key:&str)->Result<V>{
    write(h,t,message,key,true)
}
pub(super) fn write(h:&Hub,t:&V,message:&str,key:&str,submit:bool)->Result<V>{
    if t["needsInput"]==true||t["startupBlock"].is_object(){return Err(CHANGED)}
    let mut b=json!({"id":t["id"],"expectedStartedAt":t["startedAt"],"deliveryId":key,"text":message,
        "queueIfBusy":submit,"waitForReady":true,"submit":submit});
    if !text(&t["sessionId"]).is_empty(){b["expectedSessionId"]=t["sessionId"].clone()}
    let (code,Json(r))=Handle::current().block_on(crate::chat::run(h.clone(),"send",b,false));
    if !code.is_success()||r["ok"]!=true{return Err(CHANGED)}
    Ok(r)
}
pub(super) fn run(h:&Hub,b:&V,approved:bool)->Result<V>{
    let d=db()?;
    let new=b["forceNew"]==true;
    if new&&!approved&&(d["mode"]!="on"||json!(query::folder(text(&d["cwd"]))?)!=b["cwd"]){return Err(DENIED)}
    let (job,reused)=jobs::reserve(b)?;
    if reused{return jobs::reply(h,&job)}
    let t=if new{launch::open(h,b)?}else{
        live(h)?.into_iter().find(|t|matches(t,&b["target"])).ok_or(MISSING_TERM)?
    };
    let key=text(&job["id"]);
    let job=jobs::bind(key,&t)?;
    if !approved&&!permitted(&db()?,&t){return Err(DENIED)}
    let context=text(&b["context"]);
    let r=if context.is_empty(){V::Null}else{
        submit(h,&t,&format!("[Hub 작업 {key}]\n{context}"),key)?
    };
    transaction(|d|{
        if !approved&&!permitted(d,&t){return Err(DENIED)}
        control::grant(d,&t,if approved{"user"}else{"dot"},&b["id"])?;
        Ok(V::Null)
    })?;
    jobs::finish(key,&r)?;
    Ok(json!({"ok":true,"term":info(&t),"mode":if new{"new-session"}else{"existing-term"},
        "queueId":r["queueId"],"job":{"id":job["id"],"termId":id(&t),"state":"queued"}}))
}
