use super::*;
mod recent;
use crate::redaction::clean;
fn item(msg:&V,token:&str)->Option<V>{
    let role=text(&msg["role"]);
    let text=clean(text(&msg["text"]).trim(),token);
    if !matches!(role,"assistant"|"user")||text.is_empty()||text.starts_with(['⚙','❓']){return None}
    Some(json!({"role":role,"text":text.chars().take(1600).collect::<String>(),"truncated":text.chars().count()>1600}))
}
fn read(task:&V,link:&V,hidden:&HashSet<&str>,token:&str,term:&V)->Option<V>{
    if let Some(id)=task["lastRun"]["apiChatId"].as_str().filter(|s|!s.is_empty()){
        if hidden.contains(id){return None}
        let mut v=crate::structured::project_activity(id,token)?;
        v["question"]=json!(text(&v["question"]["title"]));
        v["destination"]=json!({"kind":"structured","id":id});
        return Some(v)
    }
    let sid=activity::session(task,link,hidden);
    if sid.is_none()&&!text(&task["lastSessionId"]).is_empty(){return None}
    let mut list=sid.map(|id|recent::load(id,token)).unwrap_or_default();
    if !list.iter().any(|m|m["role"]=="assistant"){
        if let Some(reply)=item(&json!({"role":"assistant","text":task["lastOutput"]}),token){list.push(reply)}
    }
    let dest=if term.is_object()&&term["sessionId"].as_str().is_none_or(|id|!hidden.contains(id)&&sid.is_none_or(|s|s==id)){
        Some(json!({"kind":"term","id":term["id"]}))
    }else{sid.map(|id|json!({"kind":"recent","id":id}))};
    if dest.is_none()&&list.is_empty(){return None}
    Some(json!({"messages":list,"destination":dest}))
}
pub(super) fn attach(p:&V,link:&V,turns:&mut [V],keys:&mut Vec<String>,hidden:&HashSet<&str>,token:&str,terms:&[V]){
    for (i,j,k) in crate::projects::attention::owners(p,turns){
        let task=&p["tasks"][k];
        if let Some(v)=read(task,link,hidden,token,activity::live(p,task,terms)){
            let answer=rows(&v["messages"]).iter().rev().find(|m|m["role"]=="assistant");
            if answer.is_some()||!text(&v["question"]).is_empty(){
                let reply=answer.map(|m|text(&m["text"])).unwrap_or("");
                keys.push(tag(&json!([task["id"],reply,v["question"]])));
            }
            turns[i]["cards"][j]["activity"]=v;
        }
    }
}
