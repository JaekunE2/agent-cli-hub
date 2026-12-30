use super::*;
mod ownership;
mod files;
pub(crate) async fn remove(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return deny((StatusCode::FORBIDDEN,"허브 PC에서만 삭제할 수 있습니다."))}
    let id=text(&b["id"]);
    if id.is_empty()||id.len()>80||!id.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'_'|b'-'))||
        !b["revision"].is_u64()||["stopRunning","deleteWiki","deleteConversations"].iter().any(|k|
            b.get(*k).is_some_and(|v|!v.is_boolean())){return deny(INVALID)}
    match tokio::spawn(apply(h,headers,b)).await{
        Ok(Ok(v))=>(StatusCode::OK,Json(v)),
        Ok(Err(r))=>r,_=>deny(IO)
    }
}
async fn apply(h:Hub,headers:HeaderMap,b:V)->Output{
    let key=crate::schedule::storage::digest(text(&b["id"]).as_bytes());
    let _lock=LOCKS[usize::from_str_radix(&key[..2],16).unwrap()%64].try_lock().map_err(|_|deny(FROZEN))?;
    let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|deny(IO))?;
    let input=b.clone();
    let (stops,ids)=spawn_blocking(move||ownership::inspect(&input,&terms))
        .await.map_err(|_|deny(IO))?.map_err(deny)?;
    for term in &stops{
        let (code,Json(v))=crate::lifecycle::run(h.clone(),"/api/term/close",term.clone(),true).await;
        if !code.is_success()||v["ok"]!=true{return Err(conflict("전용 터미널을 안전하게 종료하지 못해 프로젝트를 유지했습니다."))}
    }
    let mut removed=0;
    for id in ids{
        let (code,Json(v))=sessions::erase::post(State(h.clone()),headers.clone(),Json(json!({"id":id}))).await;
        if !code.is_success(){
            return Err((code,Json(json!({"removed":removed,"error":format!("원본 대화 {removed}개 삭제 후 중단했습니다. 프로젝트와 작업 파일은 유지됩니다.")}))))
        }
        if v["deletedCli"]==true{removed+=1}
    }
    let pending=spawn_blocking(move||files::detach(&b,&key)).await.map_err(|_|deny(IO))?.map_err(deny)?;
    for topic in ["projects","overview","recent"]{crate::events::publish(&h.bus,topic,&json!({}))}
    Ok(json!({"ok":true,"removed":removed,"stopped":stops.len(),"cleanupPending":pending}))
}
