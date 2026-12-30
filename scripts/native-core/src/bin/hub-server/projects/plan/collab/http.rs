use super::*;
use axum::extract::DefaultBodyLimit;
use axum::http::Method;
pub(in crate::projects::plan) fn routes()->Router<Hub>{
    Router::new().route("/api/projects/{id}/collab",get(local))
        .route("/api/projects/{id}/collab/{*tail}",get(local).post(write).delete(local))
        .layer(DefaultBodyLimit::max(65536))
}
async fn local(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,m:Method,Query(q):Query<Params>)->Reply{
    if !sessions::local(&headers){return forbidden()}
    handle(h,uri.path(),json!(q),None,m.as_str(),false).await
}
async fn write(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return forbidden()}
    handle(h,uri.path(),V::Null,Some(b),"POST",false).await
}
pub(crate) async fn handle(h:Hub,path:&str,q:V,b:Option<V>,method:&str,remote:bool)->Reply{
    if !matches!(method,"GET"|"POST"|"DELETE"){return invalid()}
    let Ok(decoded)=path.trim_end_matches('/').split('/').map(|s|percent_encoding::percent_decode_str(s).decode_utf8()).collect::<std::result::Result<Vec<_>,_>>()else{return invalid()};
    let parts=decoded.iter().map(|s|s.as_ref()).collect::<Vec<&str>>();
    let ["","api","projects",id,"collab",tail @ ..]=parts.as_slice()else{return missing()};
    if !valid(id)||!tail.iter().all(|s|valid(s))||tail.len()>3{return invalid()}
    let mut body=b.unwrap_or(q);
    if body.is_null()&&method!="POST"{body=json!({})}
    if !body.is_object()||body.to_string().len()>65536{return invalid()}
    if clean(&body.to_string(),&h.auth.token)!=body.to_string(){return invalid()}
    if remote&&(matches!(tail.first().copied(),Some("events"|"dialogue"|"wake"))||
        body["force"]==true||body["status"]=="decided"||body["finalDecider"].is_object()){return forbidden()}
    let id=id.to_string();
    let answer=if method=="POST"&&*tail==["dialogue"]&&body.get("sessions").is_none(){
        meeting::start(&h,&id,body).await
    }else{room::request(&h,&id,method,tail,body,remote).await};
    match answer{
        Ok(v) if v["staleDenied"]==true=>error(StatusCode::CONFLICT,"STALE_VERSION_APPROVAL","이전 버전의 검토로 지금 작업을 승인할 수 없습니다."),
        Ok(mut v)=>{
            if method=="POST"&&matches!(tail.first().copied(),Some("questions"|"wake"|"dialogue"|"threads")){
                wake::start(&h,&id)
            }
            v["ok"]=json!(true);
            if remote{crate::library::remote::redact(&mut v,&h.auth.token);}
            ok(v)
        }
        Err(e)=>e
    }
}
