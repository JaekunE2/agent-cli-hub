use super::*;
pub(super) async fn bind(h:&Hub,t:&Target,b:&V,out:&mut V)->Result<()>{
    let (list,_)=h.host.display(&h.auth.token).await.map_err(|_|stale())?;
    let u=list.iter().find(|v|v["id"]==b["termId"]&&v["exited"].is_null()&&
        v["startedAt"].is_u64()&&!text(&v["sessionId"]).is_empty()&&
        v["operator"]!=true&&v["research"]!=true&&!v["remoteRun"].is_object()).ok_or_else(stale)?;
    let path=files::absolute(text(&u["cwd"])).map_err(|_|stale())?;
    if !path.to_string_lossy().eq_ignore_ascii_case(&t.cwd){return Err(stale())}
    out["termId"]=u["id"].clone();
    out["startedAt"]=u["startedAt"].clone();
    out["sessionId"]=u["sessionId"].clone();
    Ok(())
}
pub(super) async fn send(h:&Hub,t:&Target,r:&V)->&'static str{
    let link=text(&r["url"]);
    let message=format!("CI가 커밋 {}에서 실패했습니다. {link}\n원인을 확인하고 이 작업 폴더에서 수정한 뒤 관련 테스트를 실행하세요.",text(&r["commit"]));
    if t.project.is_object(){
        let b=json!({"projectId":t.project["id"],"taskId":t.task["id"],"requestId":r["requestId"],
            "mode":"after","text":message,"termId":t.task["termId"],"sessionId":t.task["lastSessionId"]});
        let (_,Json(out))=crate::projects::details::reply::post(h.clone(),b).await;
        return match text(&out["state"]){"accepted"=>"sent","queued"=>"queued","uncertain"=>"uncertain",_=>"needs-review"}
    }
    let mut now=json!({});
    if bind(h,t,r,&mut now).await.is_err()||now["startedAt"]!=r["startedAt"]||now["sessionId"]!=r["sessionId"]{
        return "stale"
    }
    let b=json!({"id":r["termId"],"expectedSessionId":r["sessionId"],"expectedStartedAt":r["startedAt"],
        "deliveryId":format!("ci-{}",text(&r["requestId"])),"submit":true,"text":message,"afterTurn":true,"queueIfBusy":true});
    let (_,Json(out))=crate::chat::run(h.clone(),"send",b,false).await;
    if out["ok"]==true{"sent"}else if out["delivery"]=="not-sent"{"error"}else{"uncertain"}
}
