use super::*;
pub(super) fn validate(b:&V,t:&V,remote:bool)->Result<()>{
    if b.get("killPids").is_some_and(|v|!v.is_null()&&!v.as_array().is_some_and(Vec::is_empty)){
        return Err(skip("하위 프로세스 강제 종료는 지원하지 않습니다."))
    }
    if let Some(sid)=b.get("deleteSessionId"){
        if remote{return Err(denied())}
        if !crate::schedule::input::uuid(text(sid))||*sid!=t["sessionId"]||t["operator"]==true{
            return Err(skip("삭제할 원본 대화가 이 터미널에 연결되어 있지 않습니다."))
        }
    }
    Ok(())
}
pub(super) async fn finish(h:Hub,t:V,op:&str,b:V,headers:Option<HeaderMap>)->Result<V>{
    crate::events::publish(&h.bus,"overview",&json!({}));
    if op=="discard"{return Ok(json!({"ok":true,"removed":true}))}
    if op=="close"&&b.get("deleteSessionId").is_some(){
        let sid=&b["deleteSessionId"];
        let (code,Json(v))=sessions::erase::post(State(h),headers.ok_or_else(denied)?,Json(json!({"id":sid}))).await;
        return Ok(if code==Code::OK&&v["deletedCli"]==true{
            json!({"ok":true,"deletedSessionId":sid,"cleanupPending":v["cleanupPending"]==true})
        }else{
            json!({"ok":true,"historyError":"원본 대화 삭제를 확인하지 못했습니다. 최근 대화를 확인하세요."})
        })
    }
    if t["sessionId"].is_string(){
        spawn_blocking(move||sessions::bind(&h,text(&t["id"]),text(&t["sessionId"]),
            t["startedAt"].as_u64().unwrap_or_default())).await.map_err(|_|offline())?;
    }
    Ok(json!({"ok":true}))
}
