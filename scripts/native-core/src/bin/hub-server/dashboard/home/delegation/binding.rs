use super::*;

pub fn term_id(v:&V)->String{v.as_u64().map_or_else(||text(v).to_owned(),|id|id.to_string())}
pub async fn busy(h:&Hub,row:&V)->Result<bool>{
    let id=term_id(&row["termId"]);
    let sid=text(&row["sessionId"]);
    if id.is_empty(){
        if !row["expectedStartedAt"].is_null(){return Err(CONFLICT)}
        return Ok(false)
    }
    if id.len()>20 || !id.bytes().all(|c|c.is_ascii_digit()) || !row["expectedStartedAt"].is_u64(){return Err(BAD)}
    let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|IO)?;
    let t=terms.iter().find(|t|term_id(&t["id"])==id && t["exited"].is_null() &&
        t["startedAt"]==row["expectedStartedAt"] && text(&t["sessionId"])==sid).ok_or(CONFLICT)?;
    Ok(t["needsInput"]==true||t["turnActive"]==true||matches!(text(&t["status"]),"busy"|"working"|"waiting"))
}
pub async fn context(h:&Hub,row:&V)->Result<String>{
    let sid=text(&row["sessionId"]).to_owned();
    if sid.is_empty(){return Ok(String::new())}
    let id=sid.clone();
    let token=h.auth.token.clone();
    let chat=tokio::task::spawn_blocking(move||{
        if policy::read().ok_or(IO)?.hidden.contains(&id)||policy::archived().ok_or(IO)?.contains(&id){return Err(CONFLICT)}
        if id.starts_with("chat-"){return crate::structured::project_activity(&id,&token).map(Some).ok_or(CONFLICT)}
        Ok(None)
    }).await.map_err(|_|IO)??;
    let doc=if let Some(v)=chat{v}else{
        let q=std::collections::HashMap::from([("id".into(),sid),("limit".into(),"6".into())]);
        let (status,Json(v))=crate::history::serve(q,true,false).await;
        if status!=StatusCode::OK{return Err(CONFLICT)}
        v
    };
    if matches!(text(&doc["status"]),"working"|"waiting"|"busy"|"stopping"){return Err(CONFLICT)}
    let items=rows(&doc["messages"]);
    let mut parts=vec![];
    for m in items.iter().skip(items.len().saturating_sub(6)){
        if !matches!(text(&m["role"]),"user"|"assistant") || m["secret"]==true || m["isSecret"]==true{continue}
        let body=text(&m["text"]);
        if body.is_empty()||body.starts_with("<|start|>assistant<|channel|>"){continue}
        let clean=crate::redaction::clean(body,&h.auth.token).chars().take(1300).collect::<String>();
        parts.push(json!({"role":m["role"],"text":clean}));
    }
    Ok(json!(parts).to_string())
}
