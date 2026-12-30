use super::*;

pub async fn create(h:Hub,b:V)->Result<V>{
    let mut sid=text(&b["sessionId"]).to_string();
    let tid=b["termId"].as_u64().map_or_else(||text(&b["termId"]).to_owned(),|n|n.to_string());
    if !tid.is_empty(){
        let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|IO)?;
        let term=terms.iter().find(|t|t["id"]==tid && t["exited"].is_null()).ok_or(CONFLICT)?;
        let current=text(&term["sessionId"]);
        if !sid.is_empty() && current!=sid {return Err(CONFLICT)}
        sid=current.to_string();
    }
    if !crate::history::files::valid(&sid){return Err(MISSING)}
    let q=Params::from([("id".into(),sid.clone()),("limit".into(),"40".into())]);
    let (code,Json(source))=crate::history::serve(q,true,false).await;
    if code!=Code::OK{return Err(MISSING)}
    let mut spec=json!({"action":"create","agent":"local","serverId":b.get("serverId").map_or("default",text),
        "account":b["model"],"cwd":source["cwd"],"effort":b.get("effort").map_or("auto",text)});
    input::validation::preflight(&spec).await?;
    let token=h.auth.token.clone();
    let result=spawn_blocking(move||{
        use crate::history::policy;
        let _lock=settings::WRITE.lock().map_err(|_|IO)?;
        if policy::read().ok_or(IO)?.hidden.contains(&sid)||policy::archived().ok_or(IO)?.contains(&sid){return Err(MISSING)}
        let groups=policy::load("session-groups.json").ok_or(IO)?;
        let assignments=&groups["assignments"];
        if let Some(group)=assignments.get(format!("sid:{sid}")).or_else(||assignments.get(format!("term:{tid}"))){
            spec["group"]=group.clone();
        }
        let mut doc=config::new(&spec)?;
        doc["messages"]=payload::recent(&source,&token)?;
        doc["title"]=json!(crate::redaction::clean(text(&source["title"]),&token));
        disk::save_new(&doc)?;
        let mut out=json!({"ok":true,"id":doc["id"]});
        if crate::sessions::assign_chat(text(&doc["id"]),text(&doc["group"])).is_err(){out["groupError"]=json!(IO.1)}
        Ok(out)
    }).await.map_err(|_|IO)??;
    crate::events::publish(&h.bus,"recent",&json!({}));
    Ok(result)
}
