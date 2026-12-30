use super::*;
pub(super) async fn lookup(h:&Hub,q:Params,apply:bool)->Checked<Scope>{
    let list=if q.contains_key("term"){
        h.host.display(&h.auth.token).await.map_err(|_|unavailable())?.0
    }else{vec![]};
    spawn_blocking(move||resolve(q,&list,apply)).await.map_err(|_|unavailable())?
}
pub(in crate::projects::compare) fn resolve(q:Params,list:&[V],apply:bool)->Checked<Scope>{
    if q.contains_key("project")||q.contains_key("task"){return Err(bad())}
    let (id,cwd,chat)=if let Some(sid)=q.get("sid"){
        if q.contains_key("term")||q.contains_key("startedAt")||sid.is_empty(){return Err(bad())}
        let path=crate::structured::held::comparison(sid,apply).ok_or_else(stale)?;
        (sid.clone(),path,json!({"sid":sid}))
    }else{
        let term=q.get("term").ok_or_else(bad)?;
        let when=q.get("startedAt").ok_or_else(bad)?;
        let mut matches=list.iter().filter(|u|u["id"]==term.as_str());
        let t=matches.next().ok_or_else(stale)?;
        if matches.next().is_some()||!t["exited"].is_null()||(!t["remoteRun"].is_null()&&t["remoteRun"]!=false)||
            t["startedAt"].as_u64().unwrap_or(0)==0||&t["startedAt"].to_string()!=when||
            t["projectTask"]["readOnly"]==true||t["operator"]==true||t["retiring"]==true||
            apply&&(t["status"]!="idle"||t["turnActive"]==true||t["inputDraft"]==true||
                t["needsInput"]==true||t["queuedChatCount"].as_u64().unwrap_or(0)>0){return Err(stale())}
        let sid=s(&t["sessionId"]);
        if !sid.is_empty()&&crate::history::policy::read().is_none_or(|p|p.hidden.contains(sid)){return Err(stale())}
        let hash=digest(json!([t["id"],t["startedAt"],t["cwd"]]).to_string().as_bytes());
        (format!("chat-{hash}"),s(&t["cwd"]).to_owned(),pick(t,"id startedAt sessionId"))
    };
    let path=files::absolute(&cwd).map_err(|_|bad())?;
    Scope::new(id,json!({"id":"compare","stage":"planned"}),path,chat,q)
}
