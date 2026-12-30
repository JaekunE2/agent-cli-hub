use super::*;
use crate::store::artifacts;
pub(super) async fn get(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Response{
    if !crate::sessions::local(&headers){return denied().into_response()}
    spawn_blocking(move||diagram::fetch(&q,&h.auth.token)).await
        .unwrap_or_else(|_|Err(failed())).unwrap_or_else(|r|r.into_response())
}
pub(super) async fn post(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,
    Query(q):Query<Params>,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return denied()}
    let report=uri.path().ends_with("/report");
    let terms=if !s(&b["sessionId"]).is_empty()||b["termId"].is_number()||!s(&b["termId"]).is_empty(){
        match h.host.display(&h.auth.token).await{Ok((terms,_))=>terms,Err(_)=>return failed()}
    }else{vec![]};
    let token=h.auth.token.clone();
    let result=spawn_blocking(move||{
        let target=scope::select(&q,&b,&terms,report)?;
        if !report&&q.get("id").is_none_or(|id|id.is_empty())&&target.owner.is_null(){return Err(denied())}
        let value=if report{report::save(&target,&b,&token)?}else{diagram::create(&target,s(&b["locale"]),&token)?};
        Ok((value,target.owner))
    }).await;
    let (mut value,owner)=match result{Ok(Ok(v))=>v,Ok(Err(r))=>return r,Err(_)=>return failed()};
    let pinned=if owner.is_null(){false}else if report{
        let pin=json!({"path":value["path"],"session":owner["sessionId"],"term":owner["id"],
            "title":"코드 아키텍처 보고서"});
        artifacts::add(headers,State(h),Json(pin)).await.is_ok()
    }else{
        let mut file=value["artifact"].clone();
        file["title"]=json!("프로젝트 아키텍처 다이어그램");
        artifacts::attach_diagram(&owner,file).await
    };
    value["pinned"]=json!(pinned);
    ok(value)
}
