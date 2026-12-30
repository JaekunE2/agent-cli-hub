use axum::{Json,extract::Request,http::StatusCode};
use serde_json::{Value as V,json};
fn error(code:&str,msg:&str)->(StatusCode,Json<V>){
    let status=if code=="BODY_TOO_LARGE"{StatusCode::PAYLOAD_TOO_LARGE}else{StatusCode::BAD_REQUEST};
    (status,Json(json!({"code":code,"error":msg})))
}
type Reply=(StatusCode,Json<V>);
pub async fn input(req:Request,op:&str)->Result<V,Reply>{
    if !super::schedule_read::local(req.headers()){
        return Err((StatusCode::FORBIDDEN,Json(json!({"code":"LOCAL_REQUIRED","error":"Local access required"}))))
    }
    if !req.headers().get("content-type").and_then(|v|v.to_str().ok())
        .is_some_and(|s|s.split(';').next().unwrap_or("").trim().eq_ignore_ascii_case("application/json")){
        return Err(error("INVALID_JSON","Expected application/json"))
    }
    let Ok(bytes)=axum::body::to_bytes(req.into_body(),65536).await else{
        return Err(error("BODY_TOO_LARGE","Schedule request exceeds 64 KiB"))
    };
    let Ok(body)=serde_json::from_slice::<V>(&bytes)else{return Err(error("INVALID_JSON","Invalid JSON body"))};
    if let Err((code,msg))=crate::schedule::input::check(op,&body){return Err(error(code,msg))}
    Ok(body)
}
pub async fn preview(req:Request)->Reply{
    let body=match input(req,"preview").await{Ok(v)=>v,Err(e)=>return e};
    match crate::schedule::preview::times(&body["trigger"],crate::usage::millis()){
        Ok(v)=>(StatusCode::OK,Json(v)),Err(e)=>error("INVALID_TRIGGER",e)
    }
}
