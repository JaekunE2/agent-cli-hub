use super::*;

pub(in crate::store) async fn deliver(h:&Hub,term:&V,prompt:&str)->Result<(),Fail>{
    let prompt=prompt.trim().replace("\r\n","\n");
    if !crate::schedule_term::prompt(&prompt){return Err(fail(Code::BAD_REQUEST,"메시지 길이와 제어 문자를 확인하세요."))}
    let id=crate::auth::random().map_err(|_|unavailable())?;
    let input=&id[..32];
    let body=json!({"id":term["id"],"expectedStartedAt":term["startedAt"],"expectedApp":term,
        "inputId":input,"data":format!("\x1b[200~{prompt}\x1b[201~\r")});
    let url=format!("http://127.0.0.1:{}/app-input",h.host.port);
    let r=h.host.client.post(url).header("x-token",&h.auth.token).json(&body).send().await;
    let uncertain=||fail(Code::BAD_GATEWAY,"전달 결과를 확인할 수 없습니다. 재전송 전에 터미널을 확인하세요.");
    let result=r.map_err(|_|uncertain())?;
    if result.status().is_client_error(){return Err(changed())}
    let data=result.json::<V>().await.map_err(|_|uncertain())?;
    if data["ok"]!=true||data["inputId"]!=input{return Err(uncertain())}
    Ok(())
}
pub async fn send(h:HeaderMap,State(hub):State<Hub>,Id(id):Id<String>,Json(b):Json<V>)->Reply{
    local(&h)?;
    if !b.is_object(){return Err(invalid())}
    let item=app(&id).await?;
    let msg=prepare::message(item.clone(),b.clone()).await?;
    let Some(term)=find(&hub,&item).await? else{
        return Ok(Json(json!({"ok":true,"delivered":false,"file":msg.0,"message":msg.1,
            "sessionId":item["session"]["pinnedSessionId"]})))
    };
    if term["appReady"]!=true||!b["termId"].is_null()&&b["termId"]!=term["id"]||
        !b["sessionId"].is_null()&&b["sessionId"]!=term["sessionId"]{return Err(changed())}
    deliver(&hub,&term,&msg.1).await?;
    let pinned=artifacts::attach(&term,vec![json!({"path":msg.0})]).await
        .is_ok_and(|v|!rows(&v).is_empty());
    Ok(Json(json!({"ok":true,"delivered":true,"file":msg.0,"pinned":pinned,"termId":term["id"]})))
}
mod prepare;
