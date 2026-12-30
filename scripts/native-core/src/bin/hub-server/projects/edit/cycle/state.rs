use super::*;
fn pending(t:&V)->bool{matches!(text(&t["state"]),"accepted"|"running"|"unconfirmed")}
pub(in crate::projects::edit) fn uncertain(t:&V,link:&V)->bool{
    let id=text(&t["id"]);
    t["lastRun"]["apiState"]=="uncertain"||t["reviewStatus"]=="awaiting-input"||
    link["subChatReceipts"][id].as_object().is_some_and(|a|a.values().any(pending))||
    rows(&link["subChats"][id]).iter().any(|c|rows(&c["messages"]).iter().any(|m|pending(&m["turn"])))
}
pub(super) fn change(old:&V,link:&V,action:&str)->Result<V>{
    let mut p=old.clone();
    let paused=p["pausedAt"].as_u64().unwrap_or(0)>0;
    let archived=p["archivedAt"].as_u64().unwrap_or(0)>0;
    if !matches!(action,"pause"|"archive"|"restore"|"resume")||archived!=(action=="restore"){
        return Err((StatusCode::CONFLICT,"프로젝트 보관 상태를 확인하세요."))
    }
    if action=="resume"&&rows(&p["tasks"]).iter().any(|t|uncertain(t,link)){
        return Err((StatusCode::CONFLICT,"전달 여부나 응답을 확인해야 하는 작업이 있어 재개할 수 없습니다."))
    }
    if action=="resume"&&!paused||action=="pause"&&paused{return Ok(p)}
    let at=now();
    if action=="resume"{p.as_object_mut().ok_or(IO)?.remove("pausedAt");}
    else if !paused{p["pausedAt"]=json!(at)}
    if action=="archive"{p["archivedAt"]=json!(at)}
    else{p.as_object_mut().ok_or(IO)?.remove("archivedAt");}
    Ok(p)
}
