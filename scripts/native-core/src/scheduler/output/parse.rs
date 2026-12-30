use super::*;
pub fn fail(r:&mut V,msg:&str){r["failed"]=json!(true);r["errorSummary"]=json!(msg)}
fn session(r:&mut V,id:&V){
    let s=text(id);
    if (1..=128).contains(&s.len())&&s.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'-'|b'_')){
        r["sessionId"]=id.clone()
    }
}
pub fn event(r:&mut V,line:&str){
    let Ok(e)=serde_json::from_str::<V>(line)else{return fail(r,"Invalid CLI JSON event")};
    let item=&e["item"];
    let kind=text(&e["type"]);
    if kind=="thread.started"{session(r,&e["thread_id"])}
    if kind=="turn.completed"{r["completed"]=json!(true)}
    if matches!(kind,"turn.failed"|"error")||item["status"]=="failed"{
        let msg=[&e["error"]["message"],&e["message"],&item["error"]["message"]].into_iter()
            .find_map(|v|v.as_str().filter(|x|!x.is_empty())).unwrap_or("CLI reported failure");
        fail(r,msg)
    }
    if kind=="item.completed"&&item["type"]=="agent_message"{r["outputSummary"]=item["text"].clone()}
}
pub fn cli(r:&mut V,raw:&str,success:bool){
    let parse=|s:&str|serde_json::from_str::<V>(s).ok().filter(|v|v.is_object()||v.is_array());
    if let Some(v)=parse(raw).or_else(||raw.lines().rev().find_map(parse)){
        if let Some(id)=["session_id","sessionId","conversation_id","conversationId","thread_id"]
            .iter().map(|k|&v[*k]).find(|id|yes(id)){session(r,id)}
        if yes(&v["is_error"])||yes(&v["error"]){
            let msg=[&v["error"]["message"],&v["error"],&v["result"]].into_iter()
                .find_map(|v|v.as_str().filter(|s|!s.is_empty())).unwrap_or("CLI reported failure");
            return fail(r,msg)
        }
        if let Some(msg)=["result","response","content","text","output"].iter().map(|k|&v[*k]).find(|m|!m.is_null()){
            r["outputSummary"]=if msg.is_string(){msg.clone()}else{json!(msg.to_string())};
        }
    }else{r["outputSummary"]=json!(raw)}
    r["completed"]=json!(success);
}
