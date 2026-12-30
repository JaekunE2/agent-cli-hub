use super::*;
pub(super) fn error((code,msg):Fail)->Reply{(code,Json(json!({"ok":false,"error":msg})))}
pub async fn get(State(h):State<Hub>,OriginalUri(uri):OriginalUri,Query(q):Query<Params>,headers:HeaderMap)->Reply{
    if !local(&headers){return error(DENIED)}
    run(h,uri.path(),q,None,false).await
}
pub async fn post(State(h):State<Hub>,OriginalUri(uri):OriginalUri,Query(q):Query<Params>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !local(&headers){return error(DENIED)}
    run(h,uri.path(),q,Some(b),false).await
}
pub(crate) async fn run(h:Hub,path:&str,q:Params,b:Option<V>,remote:bool)->Reply{
    if b.as_ref().is_some_and(|v|!v.is_object()){return error(INVALID)}
    if path=="/api/session/traces"&&b.is_none(){return crate::history::extras::serve(h,path,q,remote).await}
    if path=="/api/session/reference"{
        return match reference::run(h,q,b,remote).await{Ok(v)=>(Code::OK,Json(v)),Err(e)=>error(e)}
    }
    let input=b.as_ref().unwrap_or(&V::Null);
    let aliases=matches!(path,"/api/favorites"|"/api/transcript/title")||path=="/api/session-groups"&&(
        matches!(text(&input["action"]),"assign"|"move-session")||
        input["action"]=="create"&&!list(&input["keys"]).is_empty());
    let terms=if aliases{
        let Ok((terms,_))=h.host.display(&h.auth.token).await else{return error(IO)};
        terms
    }else{vec![]};
    let path=path.to_owned();
    let work=tokio::task::spawn_blocking(move||{
        let _write=if b.is_some(){Some(WRITE.write().map_err(|_|IO)?)}else{None};
        let _read=if b.is_none(){Some(WRITE.read().map_err(|_|IO)?)}else{None};
        let result=match path.as_str(){
            "/api/transcript/title"=>titles::rename(b.as_ref().ok_or(INVALID)?,&terms)?,
            "/api/favorites"=>favorites::write(b.as_ref().ok_or(INVALID)?,&terms)?,
            "/api/session-groups"=>group::handle(b.as_ref(),&terms,remote)?,
            _=>wiki::handle(&path,&q,b.as_ref())?
        };
        if path=="/api/transcript/title"{crate::events::publish(&h.bus,"recent",&json!({}))}
        if b.is_some(){crate::events::publish(&h.bus,"overview",&json!({}))}
        Ok(result)
    }).await;
    match work{
        Ok(Ok(v))=>(Code::OK,Json(v)),
        Ok(Err(e))=>error(e),
        _=>error(IO)
    }
}
