use super::*;
mod payload;
mod import;
mod launch;
pub(crate) use launch::start;

pub async fn post(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    let result=if !headers.contains_key("host") || !crate::sessions::local(&headers){
        Err(cli::DENIED)
    }else{
        match text(&b["target"]) {
            "api"=>import::create(h,b).await.map(|v|(Code::CREATED,v)),
            "cli"=>export(h,b).await.map(|v|(Code::OK,v)),
            _=>Err(UNSUPPORTED)
        }
    };
    match result{
        Ok((code,v))=>(code,Json(v)),
        Err((code,error))=>(code,Json(json!({"ok":false,"error":error})))
    }
}

async fn export(h:Hub,b:V)->Result<V>{
    let id=text(&b["sessionId"]).to_owned();
    let agent=text(&b["agent"]);
    if !matches!(agent,"claude"|"codex"|"agy"){return Err(UNSUPPORTED)}
    let target=json!({"account":format!("__cli__:{agent}")});
    let source=spawn_blocking(move||{
        let _lock=settings::WRITE.lock().map_err(|_|IO)?;
        let (_,doc)=disk::visible(&id)?;
        if doc["agent"]!="local" || crate::history::policy::archived().ok_or(IO)?.contains(&id) {return Err(MISSING)}
        if runtime::active(&id)?.is_some() || !rows(&doc["queue"]).is_empty() ||
           !rows(&doc["pendingQuestions"]).is_empty() || !doc["pendingProjectReply"].is_null() ||
           matches!(text(&doc["status"]),"working"|"waiting"|"stopping"){return Err(CONFLICT)}
        Ok(doc)
    }).await.map_err(|_|IO)??;
    start(h,source,target,String::new()).await
}
