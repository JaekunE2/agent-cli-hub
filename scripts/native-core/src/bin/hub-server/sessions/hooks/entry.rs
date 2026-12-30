use super::*;
pub(super) fn key(s:&str)->bool{
    !s.is_empty()&&s.len()<=120&&s.bytes().all(|c|c.is_ascii_alphanumeric()||b"_-.".contains(&c))&&s!="."&&s!=".."
}
fn short(s:&str,token:&str)->bool{
    key(s)&&crate::redaction::clean(s,token)==s
}
pub(super) fn parse(b:&V,tid:&str,sid:&str,token:&str)->Result<V>{
    if !key(tid)||!sid.is_empty()&&!crate::history::files::valid(sid){return Err(INVALID)}
    let pick=|a:&str,c:&str|b[a].as_str().unwrap_or_else(||text(&b[c]));
    let tool=pick("tool_name","tool");
    if tool.is_empty()||tool.len()>80||!tool.bytes().all(|c|c.is_ascii_alphanumeric()||b"_-.:".contains(&c))||
        crate::redaction::clean(tool,token)!=tool{return Err(INVALID)}
    let status=if b["is_error"]==true||b["tool_response"]["is_error"]==true||b["error"].is_string()||
        b["hook_event_name"]=="PostToolUseFailure"||b["status"]=="error"{"error"}
        else if b["hook_event_name"]=="PreToolUse"||b["status"]=="start"{"start"}else{"done"};
    // Only retain the file name for file tools. Command text, prompts and output are private.
    let mut target="";
    if matches!(tool,"Read"|"Edit"|"Write"|"MultiEdit"|"NotebookEdit"|"Glob"|"Grep"){
        if let Some(name)=b["tool_input"]["file_path"].as_str().or_else(||b["target"].as_str())
            .and_then(|p|p.rsplit(['/', '\\']).next()).filter(|s|short(s,token)&&!s.starts_with('.')){
            target=name;
        }
    }
    let mut e=json!({"ts":now(),"termId":tid,"sessionId":sid,"tool":tool,"status":status,"target":target});
    for (k,v) in [("callId",pick("tool_use_id","callId")),("subagentId",pick("agent_id","subagentId"))]{
        let v=if v.is_empty(){text(&b[if k=="subagentId"{"subagent_id"}else{"call_id"}])}else{v};
        if short(v,token){e[k]=json!(v)}
    }
    Ok(e)
}
