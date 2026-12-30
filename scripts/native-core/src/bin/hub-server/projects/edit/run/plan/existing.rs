use super::*;
pub(super) fn lookup(p:&V,t:&V,b:&V,terms:&[V],token:&str)->std::result::Result<Option<V>,Reply>{
    if b["_improvement"].is_string()&&b["_revision"]!=p["revision"]{return Err(deny(STALE))}
    let pending=&t["nativeLaunch"];
    if b["_automatic"]==true&&!auto::eligible(p,t){return Err(deny(STALE))}
    if p["worktreeIsolation"]==true&&text(&t["worktreePath"]).is_empty()&&
        !t["writePaths"].as_array().is_some_and(Vec::is_empty){
        return Err(conflict("지정한 격리 작업 폴더를 먼저 연결하세요."))
    }
    let mut running=terms.iter().filter(|v|v["projectTask"]["projectId"]==p["id"]&&
        v["projectTask"]["taskId"]==t["id"]&&v["exited"].is_null());
    if let Some(term)=running.next(){
        let prior=if pending.is_object(){pending}else{&t["lastRun"]};
        if running.next().is_some()||term["agent"]!=prior["agent"]||term["id"]!=prior["termId"]||term["projectTask"]["runId"]!=prior["runId"]||
            !pending.is_object()&&(term["startedAt"]!=prior["startedAt"]||
                !text(&t["lastSessionId"]).is_empty()&&t["lastSessionId"]!=term["sessionId"]){
            return Err(conflict("카드에 연결된 터미널이 변경되었습니다."))
        }
        let mut out=term.clone();
        out["alreadyRunning"]=json!(true);
        out["existing"]=json!(true);
        return Ok(Some(out))
    }
    if pending.is_object(){return Err(unknown())}
    if let Some(id)=t["lastRun"]["apiChatId"].as_str().filter(|s|!s.is_empty()){
        if t["lastRun"]["endedAt"].is_null()||b["retry"]!=true{
            if crate::structured::project_activity(id,token).is_none(){return Err(unknown())}
            return Ok(Some(json!({"id":id,"apiChatId":id,"alreadyRunning":true,"existing":true})))
        }
    }
    Ok(None)
}
