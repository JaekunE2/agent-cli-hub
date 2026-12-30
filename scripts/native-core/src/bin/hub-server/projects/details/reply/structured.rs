use super::*;
pub(in crate::projects::details) fn view(p:&V,t:&V,link:&V,hidden:&std::collections::HashSet<&str>,token:&str)->Option<V>{
    let id=super::super::activity::session(t,link,hidden)?;
    let r=&t["lastRun"];
    if r["apiChatId"]!=id||r["agent"]!="local"{return None}
    let v=crate::structured::project_activity(id,token)?;
    if v["projectId"]!=p["id"]||v["taskId"]!=t["id"]{return None}
    let receipts=crate::structured::held::list(id,p,t)?;
    let active=r["pendingDelivery"].is_null()&&t["stage"]=="doing"&&t["reviewPaused"]!=true&&r["endedAt"].is_null()&&
        t["reviewStatus"]=="awaiting-input"&&v["status"]=="done"&&r["apiState"]=="waiting"&&
        !rows(&receipts).iter().any(|row|row["state"]=="queued")&&
        ["pausedAt","archivedAt"].iter().all(|k|p[*k].as_u64().unwrap_or(0)==0);
    let answers=rows(&v["messages"]).iter().filter(|m|m["role"]=="assistant").collect::<Vec<_>>();
    Some(json!({"projectId":p["id"],"taskId":t["id"],"termId":null,"sessionId":id,
        "agent":"local","canSend":active,"canDefer":active,"status":v["status"],
        "messages":v["messages"],"answers":answers,"receipts":receipts,"revision":v["revision"],
        "settingsRevision":v["settingsRevision"]}))
}
pub(super) async fn send(h:Hub,mut v:V,b:&V,input:String)->Reply{
    if !b["termId"].is_null()&&b["termId"]!=""||b["sessionId"]!=v["sessionId"]{
        return error(StatusCode::CONFLICT,"실행 대화가 변경되었습니다.")
    }
    let mut out=pick(&v,"projectId taskId sessionId termId");
    out["requestId"]=b["requestId"].clone();
    v["text"]=json!(crate::redaction::clean(&input,&h.auth.token));
    v["mode"]=b["mode"].clone();
    v["deliveryId"]=json!(format!("card-{}",text(&b["requestId"])));
    let v=pick(&v,"projectId taskId sessionId mode deliveryId text revision settingsRevision");
    match crate::projects::edit::run::held::submit(h,v).await{
        Ok(state)=>{out["state"]=json!(state);(StatusCode::OK,Json(out))}
        Err(e)=>e
    }
}
