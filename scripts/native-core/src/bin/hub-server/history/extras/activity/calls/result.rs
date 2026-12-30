use super::*;
fn body(v:&V)->String{
    if let Some(s)=v.as_str(){return s.chars().take(6000).collect()}
    if v.is_array(){return crate::history::parse::content(v).chars().take(6000).collect()}
    field(v,"content summary output").chars().take(6000).collect()
}
pub(super) fn complete(t:&mut V,p:&V,ts:i64,session:&str){
    if ts>0&&t["finishedAt"].as_i64().is_some_and(|at|at>ts){return}
    let value=p.get("output").or_else(||p.get("result")).unwrap_or(&p["content"]);
    let out=decode(value);
    let status=field(&out,"status");
    let failed=p["is_error"]==true||matches!(status,"failed"|"error"|"cancelled"|"stopped");
    let msg=if out.is_null(){body(value)}else{body(&out)};
    let child=field(&out,"agent_id agentId conversation_id conversationId");
    let is_claude=t["agent"]=="claude";
    if is_claude{
        let id=if child.is_empty(){
            msg.split_once("agentId:").and_then(|(_,s)|s.split_whitespace().next()).unwrap_or("")
        }else{child};
        if !id.is_empty()&&id.len()<=100&&id.bytes().all(|c|c.is_ascii_alphanumeric()||b"-_".contains(&c)){
            t["_child"]=id.into()
        }
    }else if files::valid(child)&&child!=session&&(t["targetSessionId"].is_null()||t["targetSessionId"]==child){
        t["targetSessionId"]=child.into();
    }
    if let Some(n)=out["nickname"].as_str(){t["name"]=json!(n.chars().take(100).collect::<String>())}
    if !msg.is_empty(){t["lastMessage"]=json!(crate::redaction::clean(&msg,""))}
    let background=status=="async_launched"||msg.contains("running in the background")||msg.contains("Async agent launched");
    if !failed&&!matches!(status,"completed"|"done"|"success")&&(background||!is_claude&&t["targetSessionId"].is_string()){return}
    if t["status"]=="stopped"{return}
    t["status"]=json!(if failed{"stopped"}else{"done"});
    t["finishedAt"]=json!(ts);
}
