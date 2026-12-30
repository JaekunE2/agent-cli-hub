use super::*;
mod reply;
mod compose;
pub(in super::super) fn send(h:&Hub,op:&str,b:&V)->Result<V>{
    let handoff=op.starts_with("handoff-session");
    let reference=handoff&&b["referenceOnly"]==true;
    let direct=if handoff{Some(&b["termId"])}else{b.get("replyTermId").filter(|v|v.is_number()||!text(v).is_empty())};
    let mut request=b.clone();
    let mut mode="";
    let mut remember=None;
    let mut relay=None;
    let mut term=None;
    if let Some(raw)=direct{
        let tid=query::term(raw)?;
        let t=live(h)?.into_iter().find(|t|id(t)==tid).ok_or(MISSING_TERM)?;
        if handoff{
            let (message,kind,key)=compose::handoff(h,b,&t,reference)?;
            request["message"]=message.into();
            mode=kind;
            remember=key;
        }
        if !reference&&(!handoff||b["replyBack"]!=false){
            relay=Some(reply::prepare(b,&t)?)
        }
        term=Some(t)
    }
    let mut message=text(&request["message"]).trim().to_string();
    if message.is_empty()||message.contains(&h.auth.token){return Err(INVALID)}
    if b["internal"]==true{
        if !message.starts_with("[Hub 자동 작업 결과]\n"){message=format!("[Hub 자동 작업 결과]\n{message}")}
    }else{
        if b["includeGuide"]==true{message.push_str("\n\n");message.push_str(GUIDE)}
        if b["includeHubSessions"]==true{message.push_str(&compose::list(h)?)}
    }
    request["message"]=message.into();
    let mut result=cli::deliver(op,&request)?;
    result["contextMode"]=mode.into();result["relayingTo"]="".into();
    if let Some(key)=remember{compose::mark(key)}
    if let Some(t)=term{
        let grant=transaction(|d|{control::grant(d,&t,"user",&V::Null)?;Ok(V::Null)});
        if grant.is_err(){
            result["warning"]="메시지는 전송됐지만 세션 공유를 저장하지 못했습니다.".into()
        }else if let Some(task)=relay{
            result["relayingTo"]=id(&t).into();
            task.arm(h.clone(),text(&request["message"]).to_owned());
        }
    }
    Ok(result)
}
