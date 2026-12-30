use super::*;
fn dispatch_payload(b:&V)->V{
    let target=text(&b["target"]).trim();
    let new=b["forceNew"]==true||matches!(target,"new"|"새 세션");
    let id=if b["termId"].is_string()||b["termId"].is_number(){b["termId"].clone()}
        else if target.starts_with("t:"){V::from(target)}else{V::Null};
    json!({"dotName":b["dotName"].as_str().unwrap_or("Script"),"forceNew":new,"termId":id,
        "query":b["query"].as_str().unwrap_or(target),"kind":b["kind"].as_str().unwrap_or("codex"),
        "cwd":text(&b["cwd"]),"context":b["context"].as_str().unwrap_or(text(&b["prompt"]))})
}
pub(super) fn call(h:&Hub,op:&str,b:&V)->Result<V>{
    let target=if op=="dispatch"{text(&b["target"])}else{text(&b["id"])};
    if matches!(op,"read"|"send"|"dispatch")&&chat::valid(target){
        if state::mode()? !="on"{return Err(NO)}
        return chat::call(h,target,op,b)
    }
    let mut v=match op{
        "ask"=>state::send(h,"send",&json!({"dotId":text(&b["dotId"]),"message":b["message"]}))?,
        "messages"=>cli::query("messages",&json!({}))?,
        "dispatch"=>state::route(h,op,&dispatch_payload(b))?,
        "decide"=>state::route(h,"sessions/decide",b)?,
        "read"|"send"|"health"=>state::external(h,op,b)?,
        "sessions"=>{
            let mut out=state::external(h,op,b)?;
            out["chats"]=if out["mode"]=="on"{chat::list(h)}else{json!([])};
            out
        }
        _=>return Err(INVALID)
    };
    crate::library::remote::redact(&mut v,&h.auth.token);
    crate::relay::redact(&mut v);
    Ok(v)
}
#[test]
fn mcp_cannot_forge_operator_actions(){
    let v=dispatch_payload(&json!({"target":"t:77","prompt":"Hi","forceUser":true,"skipPermissions":true,"cmd":"bad"}));
    assert_eq!(v["termId"],"t:77");
    for k in ["forceUser","skipPermissions","cmd"]{assert!(v.get(k).is_none())}
}
