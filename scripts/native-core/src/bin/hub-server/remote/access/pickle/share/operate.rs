use super::*;
mod read;
fn body(t:&V)->V{
    let mut v=json!({"id":t["id"],"expectedStartedAt":t["startedAt"]});
    if !text(&t["sessionId"]).is_empty(){v["expectedSessionId"]=t["sessionId"].clone()}
    v
}
pub(super) fn send(h:&Hub,op:&str,b:&V)->Result<V>{
    let raw=text(&b["term"]);
    let id=raw.strip_prefix("t:").unwrap_or(raw);
    let name=format!("t:{id}");
    if !tasks::term(&name){return Err(INVALID)}
    let t=live(h)?.into_iter().find(|t|label(t)==name).ok_or(ABSENT)?;
    let g=grant::check(&mode()?,&db()?,&t)?;
    let rt=Handle::current();
    let mut q=body(&t);
    if op=="read_session"{return read::fetch(h,b,&t,&g,q)}
    if t["needsInput"]==true{return Err((Code::CONFLICT,"사용자의 확인이 필요한 세션입니다."))}
    if op=="close_session"{
        if g["by"]!="pickle"||t["status"]=="busy"||t["queuedChatCount"].as_u64().unwrap_or(0)>0{return Err(DENY)}
        let (code,Json(v))=rt.block_on(crate::lifecycle::run(h.clone(),"/api/term/close",q,true));
        if !code.is_success()||v["ok"]!=true{return Err(COLLISION)}
        return update(h,|d|{
            d["grants"].as_array_mut().ok_or(IO)?.retain(|v|*v!=g);
            Ok(json!({"ok":true,"term":name}))
        })
    }
    if op=="stop_session"{
        if g["by"]!="pickle"{return Err(DENY)}
        q["keys"]=json!(["esc"]);
    }else{
        let msg=files::expand(&clean(text(&b["text"]),MAX_BODY))?;
        if msg.is_empty(){return Err(INVALID)}
        let marker=if g["jobId"].is_string()&&b["request"]==g["req"]{
            format!("[Hub 작업 {}]\n",text(&g["jobId"]))
        }else{String::new()};
        q["text"]=format!("{marker}[Pickle] {msg}").into();q["submit"]=true.into();
        q["waitForReady"]=true.into();q["queueIfBusy"]=true.into();
        q["deliveryId"]=secret()?.into();
    }
    let (status,Json(reply))=rt.block_on(crate::chat::run(h.clone(),"send",q,false));
    if !status.is_success()||reply["ok"]!=true{return Err(COLLISION)}
    Ok(json!({"ok":true,"term":name,"queued":reply["queued"]==true}))
}
