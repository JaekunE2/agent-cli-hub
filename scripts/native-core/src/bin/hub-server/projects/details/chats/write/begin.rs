use super::*;
mod target;
pub(super) fn send(p:&V,t:&V,l:&mut V,b:&V,i:Option<usize>,token:&str)->Checked<(String,Option<Run>)>{
    let tid=text(&t["id"]);
    if t["nativeLaunch"].is_object()||l["subChatReceipts"][tid].as_object().is_some_and(|r|r.values().any(pending))||
        rows(&l["subChats"][tid]).iter().any(|c|rows(&c["messages"]).iter().any(|m|pending(&m["turn"]))){return Err(conflict())}
    let list=list(l,tid)?;
    let mut c=match i{
        Some(i)=>body::pack::full(list[i].clone()).ok_or_else(failed)?,
        None=>json!({"id":key()?,"sessionId":"","messages":[],"createdAt":now()}),
    };
    let prev=rows(&c["messages"]);
    let prompt=if b["retryTs"].is_string(){
        if prev.len()<2||prev[prev.len()-1]["error"].is_null()||prev[prev.len()-1]["ts"]!=b["retryTs"]||
            prev[prev.len()-2]["role"]!="user"{return Err(conflict())}
        text(&prev[prev.len()-2]["text"])
    }else{text(&b["prompt"])}.trim().to_owned();
    if prompt.is_empty()||prompt.encode_utf16().count()>12000||prompt.contains(token){return Err(invalid())}
    if i.is_none(){c["title"]=json!(prompt.lines().next().unwrap_or_default().chars().take(48).collect::<String>())}
    target::apply(p,t,b,&mut c)?;
    let req=if let Some(id)=b["requestId"].as_str(){id.to_owned()}else{key()?.replace('-', "")};
    let id=text(&c["id"]).to_owned();
    c["updatedAt"]=json!(now());
    c["messages"].as_array_mut().ok_or_else(failed)?.push(json!({"role":"user","text":prompt,"ts":stamp(),
        "turn":{"id":req,"state":"running"}}));
    let task=crate::structured::task::Task::prepare(&mut c,p,t,token).map_err(|(s,e)|error(s,e))?;
    let lease=live::start(text(&p["id"]),tid,&c,&req,&task)?;
    let saved=body::pack::save(c).ok_or_else(failed)?;
    if let Some(i)=i{list[i]=saved}else{list.push(saved)}
    l["subChatReceipts"][tid][&req]=json!({"chatId":id,"state":"running","at":now()});
    Ok((id.clone(),Some(Run{_lease:lease,task,chat:id,id:req})))
}
