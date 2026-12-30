use super::*;
use crate::schedule::storage::digest;
mod receipt;
mod target;
pub(super) mod followup;
pub(crate) mod held;

pub(crate) async fn project_chat(h:Hub,spec:V)->Reply{
    match accept(h,spec).await{
        Ok(reply)=>reply,
        Err((code,error))=>{
            let state=if matches!(code,Code::BAD_REQUEST|Code::FORBIDDEN|Code::NOT_FOUND){"not-sent"}else{"unconfirmed"};
            (code,Json(json!({"error":error,"delivery":state})))
        }
    }
}

async fn accept(h:Hub,spec:V)->Result<Reply>{
    let (id,hash)=receipt::keys(&spec)?;
    let existing=(id.clone(),hash.clone());
    if let Some(reply)=spawn_blocking(move||receipt::previous(&existing.0,&existing.1)).await.map_err(|_|IO)??{
        return Ok(reply)
    }
    let (request,server)=target::request(&spec).await?;
    spawn_blocking(move||{
        let _lock=settings::WRITE.lock().map_err(|_|IO)?;
        if let Some(reply)=receipt::previous(&id,&hash)?{return Ok(reply)}
        let mut doc=config::new(&request)?;
        doc["id"]=json!(id);
        doc["projectReadOnly"]=json!(true);
        doc["allowReadTools"]=json!(false);
        doc["projectId"]=spec["projectId"].clone();
        doc["taskId"]=spec["taskId"].clone();
        doc["projectReceipt"]=json!(hash);
        if let Some(server)=server{doc["projectServer"]=json!(server)}
        let question=crate::redaction::clean(text(&spec["text"]),&h.auth.token);
        delivery::start(&mut doc,json!({"text":question,"origin":"project"}))?;
        disk::save_new(&doc)?;
        let bus=h.bus.clone();
        let explicit=target::claude(&doc);
        runtime::begin(h,doc,false,explicit)?;
        crate::events::publish(&bus,"recent",&json!({}));
        view::notify(id.clone());
        Ok((Code::ACCEPTED,Json(json!({"id":id,"status":"working","revision":1,"delivery":"accepted"}))))
    }).await.map_err(|_|IO)?
}

pub(crate) fn project_receipt(spec:&V)->Option<V>{
    let delivery=text(&spec["deliveryId"]);
    if delivery.trim().is_empty() || delivery.len()>256 || delivery.chars().any(char::is_control){return None}
    let (id,hash)=if spec.get("text").is_some(){receipt::keys(spec).ok()?}else{
        (receipt::chat_id(delivery),String::new())
    };
    let (_,Json(out))=receipt::previous(&id,&hash).ok()??;
    for key in ["projectId","taskId"]{
        if spec.get(key).is_some_and(|value|value!=&out[key]){return None}
    }
    Some(out)
}
