use super::*;
pub(in crate::launch) async fn select(h:&Hub,b:&mut V)->Result<Option<V>,Reply>{
    if b["isolateWorktree"]!=true{return Ok(None)}
    if !text(&b["resume"]).is_empty()||b["windowParent"].is_object()||b.get("parentTermId").is_some(){
        return Err(error("INVALID_ISOLATION","기존 대화와 연결된 창은 원래 작업 폴더를 유지합니다. 새 세션에서 격리하세요."))
    }
    let source=&b["isolateFrom"];
    if source.is_null(){
        if text(&b["cwd"]).trim().is_empty(){return Err(invalid())}
        return Ok(Some(V::Null))
    }
    let id=if let Some(n)=source["term"].as_u64(){n.to_string()}else{text(&source["term"]).to_owned()};
    if id.is_empty()||source["startedAt"].as_u64().unwrap_or(0)==0{return Err(invalid())}
    let (list,_)=h.host.display(&h.auth.token).await.map_err(|_|uncertain())?;
    let t=list.into_iter().find(|t|t["id"]==id&&t["startedAt"]==source["startedAt"]&&
        t["exited"].is_null()&&t["agent"]==b["kind"]&&t["operator"]!=true&&t["remoteRun"].is_null()
        &&t["projectTask"].is_null()&&t["workspaceFolders"].is_null()).ok_or_else(changed)?;
    if source["sessionId"].is_string()&&source["sessionId"]!=t["sessionId"]{return Err(changed())}
    b["cwd"]=t["cwd"].clone();
    if text(&b["cwd"]).is_empty(){return Err(changed())}
    Ok(Some(json!({"id":id,"startedAt":t["startedAt"],"cwd":t["cwd"],"sessionId":t["sessionId"]})))
}
