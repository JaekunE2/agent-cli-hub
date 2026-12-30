use super::*;
mod slot;
mod dispatch;
pub(in crate::structured) use slot::display;
pub(crate) use slot::discard;
pub(super) use dispatch::submit;

pub(in crate::structured) fn input(h:&Hub,doc:&V,b:V,q:&Params,remote:bool)->Result<(Code,V)>{
    let sid=text(&doc["id"]);
    let answering=b["action"]=="answer";
    let cancel=answering&&text(&b["promptId"]).starts_with("live-")&&b["value"]=="cancel";
    if answering&&remote&&!cancel{return Err(cli::DENIED)}
    input::validation::settings(doc,&b)?;
    if !answering&&delivery::seen(doc,&b)?{return current(sid,q,false)}
    let key=if cancel{text(&b["promptId"]).to_owned()}else{
        let seq=match b["deliveryId"].as_str(){Some(s)=>s.to_owned(),None=>uuid()?};
        format!("live-{}",&digest(json!([sid,seq]).to_string().as_bytes())[..32])
    };
    let mode=if cancel{"cancel"}else{"now"};
    crate::projects::direct_reply(h,json!({"sessionId":sid,"projectId":doc["projectId"],"taskId":doc["taskId"],
        "direct":b,"remote":remote,"mode":mode,"deliveryId":key}))?;
    view::notify(sid.to_owned());
    current(sid,q,answering)
}
fn current(sid:&str,q:&Params,answering:bool)->Result<(Code,V)>{
    let _lock=settings::WRITE.lock().map_err(|_|IO)?;
    let (_,doc)=disk::visible(sid)?;
    let v=match runtime::active(sid)?{
        Some(job)=>job.view(q)?,
        None=>view::make(&doc,None,q)
    };
    Ok((if answering{Code::OK}else{Code::ACCEPTED},v))
}

fn scope(doc:&V,b:&V)->String{
    let messages=rows(&doc["messages"]);
    let identity=json!([b["scope"],doc["projectReceipt"],doc["id"],doc["cwd"],doc["agent"],doc["account"],
        doc["serverId"],doc["model"],doc["effort"],doc["settingsRevision"],messages.len(),
        messages.last().map(|v|&v["id"])]);
    digest(identity.to_string().as_bytes())
}
