use super::*;
mod target;
pub(crate) use target::eligible;
pub(super) use target::bind;
pub(super) async fn direct(h:Hub,b:V)->Reply{
    match bind(&h,b).await{
        Ok(body)=>dispatch::request(h,"send",body,None).await,
        Err(e)=>e
    }
}
pub async fn send(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return forbidden()}
    run(h,"console-send",b,false).await
}
pub async fn read(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !crate::sessions::local(&headers){return forbidden()}
    frame(h,q,false).await
}
pub(crate) async fn frame(h:Hub,q:Params,remote:bool)->Reply{
    let target=match target::owner(&h,&json!(q),remote).await{Ok(t)=>t,Err(e)=>return e};
    bound(h,&target,q.get("context").is_some_and(|s|s=="search")).await
}
pub(crate) async fn bound(h:Hub,target:&V,search:bool)->Reply{
    if !eligible(target){return target::stale()}
    let value=|s:&str|target[s].as_str().unwrap_or("").to_owned();
    let mut scope=Params::from([
        ("id".into(),value("id")),("expectedSessionId".into(),value("sessionId")),
        ("expectedStartedAt".into(),target["startedAt"].to_string())]);
    scope.insert("expectedConsolePid".into(),target["pid"].to_string());
    let n=if search{"1000"}else{"300"};
    scope.insert("lines".into(),n.into());
    let (code,Json(mut v))=crate::read::screen(State(h),Query(scope)).await;
    if code.is_success()&&(v["pid"]!=target["pid"]||!v["exited"].is_null()){return target::stale()}
    if let Some(map)=v.as_object_mut(){
        map.retain(|key,_|matches!(key.as_str(),"ok"|"title"|"agent"|"lines"|"cols"|"rows"|"error"|"code"));
    }
    (code,Json(v))
}
