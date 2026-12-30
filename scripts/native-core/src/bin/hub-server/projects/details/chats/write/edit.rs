use super::*;
pub(super) mod branch;
pub(super) fn apply(p:&V,t:&V,l:&mut V,b:&V,method:&str,token:&str)->Checked<(String,Option<Run>)>{
    let tid=text(&t["id"]);
    let id=text(&b["chatId"]);
    let req=text(&b["requestId"]);
    if b.get("requestId").is_some()&&!valid(req){return Err(invalid())}
    if method=="POST"&&valid(req){if let Some(ack)=l["subChatReceipts"][tid][req]["chatId"].as_str(){
        return Ok((ack.into(),None))}
    }
    if live::read(text(&p["id"]),tid).is_some(){return Err(conflict())}
    let list=list(l,tid)?;
    let idx=list.iter().position(|c|c["id"]==id);
    if !id.is_empty()&&idx.is_none(){return Err(missing())}
    if method=="DELETE"||method=="PATCH"{
        let i=idx.ok_or_else(missing)?;
        if method=="DELETE"{
            if rows(&list[i]["messages"]).iter().any(|m|pending(&m["turn"]))||
                list[i]["isolation"].is_object()&&list[i]["isolation"]["closed"]!=true{return Err(conflict())}
            list.remove(i);
        }else{
            let title=text(&b["title"]).trim();
            if title.is_empty()||title.encode_utf16().count()>120||title.contains(token){return Err(invalid())}
            list[i]["title"]=json!(title);
            list[i]["updatedAt"]=json!(now());
        }
        return Ok((id.to_owned(),None))
    }
    if method!="POST"{return Err(invalid())}
    if b["branchFrom"].is_object(){return branch::make(list,idx,b,None)}
    if let Some(req)=b["confirmTurn"].as_str(){
        let i=idx.ok_or_else(missing)?;
        let turn=list[i]["messages"].as_array_mut().and_then(|items|items.iter_mut()
            .find(|m|m["turn"]["id"]==req&&pending(&m["turn"]))).ok_or_else(conflict)?;
        turn["turn"]["state"]=json!("checked");
        turn["turn"]["finishedAt"]=json!(stamp());
        l["subChatReceipts"][tid][req]=json!({"chatId":id,"state":"checked","at":now()});
        return Ok((id.to_owned(),None))
    }
    begin::send(p,t,l,b,idx,token)
}
pub(super) fn valid(s:&str)->bool{s.len()==32&&s.bytes().all(|c|c.is_ascii_hexdigit()&&!c.is_ascii_uppercase())}
