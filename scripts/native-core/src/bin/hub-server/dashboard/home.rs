use super::{Hub,State,Json,StatusCode,V,json};
use axum::{extract::OriginalUri,http::HeaderMap};
use crate::{history::policy,sessions};
pub(crate) mod delegation;
pub(crate) mod integrity;
pub(crate) mod update;
pub(crate) mod calendar;
mod calendar_text;
pub(crate) mod codex;
pub(crate) mod webhooks;
pub(crate) mod triggers;
pub(crate) mod notify;
pub(crate) mod share;
pub(crate) mod crash_recovery;
pub(crate) mod gdrive;
pub(crate) mod gflow;
mod support;
pub(crate) use support::google_logins;
pub(crate) use support::preview::{request as preview_request,shutdown as close_previews,workspace_dir};
pub(crate) use support::{converter,agy_benefits_router,research_router,gpu::{devices as gpu_devices,ticket as gpu_ticket}};
type Reply=(StatusCode,Json<V>);
type Result<T>=std::result::Result<T,StatusCode>;
const BAD:StatusCode=StatusCode::BAD_REQUEST;
const IO:StatusCode=StatusCode::SERVICE_UNAVAILABLE;
const CONFLICT:StatusCode=StatusCode::CONFLICT;
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn error(c:StatusCode)->Reply{
    let msg=match c{
        StatusCode::UNPROCESSABLE_ENTITY=>"변환할 파일의 형식과 크기, 필요한 엔진을 확인하세요.",
        IO=>"저장된 정보를 읽거나 변경할 수 없습니다.",
        CONFLICT=>"변경 사항을 새로고침한 후 다시 시도하세요.",
        StatusCode::FORBIDDEN=>"허브 PC에서만 변경할 수 있습니다.",
        StatusCode::NOT_IMPLEMENTED=>"기존 허브에서만 지원하는 기능입니다.",
        _=>"항목을 확인하세요."
    };
    (c,Json(json!({"error":msg,"ok":false})))
}
pub(crate) async fn get(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri)->Reply{
    if !sessions::local(&headers){return error(StatusCode::FORBIDDEN)}
    get_uri(h,&uri,false).await
}
pub(crate) async fn get_uri(h:Hub,uri:&axum::http::Uri,relay:bool)->Reply{
    if !relay&&uri.path()=="/api/calendar"{
        let refresh=uri.query().unwrap_or_default().split('&').any(|s|s=="refresh=dooray");
        crate::plugins::dooray::prepare(refresh).await;
    }
    if matches!(uri.path(),"/api/codex/tokens"|"/api/codex/reset-credits"){
        if relay{return error(StatusCode::FORBIDDEN)}
        let Ok(axum::extract::Query(params))=axum::extract::Query::<std::collections::HashMap<String,String>>::try_from_uri(uri)else{return error(BAD)};
        return codex::serve(h,uri.path(),json!(params),false).await
    }
    let body=if matches!(uri.path(),"/api/converter-kit"|"/api/agy/quota"|"/api/agy/benefits"){
        let Ok(axum::extract::Query(params))=axum::extract::Query::<std::collections::HashMap<String,String>>::try_from_uri(uri) else{return error(BAD)};
        Some(json!(params))
    }else{None};
    run(h,uri.path(),body,relay).await
}
pub(crate) async fn post(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,Json(body):Json<V>)->Reply{
    if !sessions::local(&headers){return error(StatusCode::FORBIDDEN)}
    if uri.path()=="/api/codex/reset-credits"{return codex::serve(h,uri.path(),body,true).await}
    run(h,uri.path(),Some(body),false).await
}
pub(crate) async fn run(h:Hub,path:&str,body:Option<V>,relay:bool)->Reply{
    if path.starts_with("/api/calendar/")&&body.is_some()&&!crate::instance::enabled(h.port,"CCD_CALENDAR_WRITE"){
        return (StatusCode::SERVICE_UNAVAILABLE,Json(json!({"error":"이 허브의 캘린더는 읽기 전용입니다."})))
    }
    let terms=if path=="/api/agy/swap"||path.starts_with("/api/system/update")||path=="/api/preview"&&body.as_ref().is_some_and(|b|b["term"].is_number()||b["term"].is_string()||b["sid"].is_string()&&!b["scheduleRunId"].is_string()){
        let Ok((terms,_))=h.host.display(&h.auth.token).await else{return error(IO)};
        terms
    }else{vec![]};
    if path=="/api/preview"&&!relay{
        return support::preview::dispatch(h,body.unwrap_or_default(),terms).await
    }
    let path=path.to_owned();
    let r=tokio::task::spawn_blocking(move||match path.as_str(){
        "/api/delegation/config"|"/api/delegation/state"=>delegation::get(&path,body,relay),
        p if p.starts_with("/api/system/update")=>update::state(p,body,relay,&terms),
        p if p.starts_with("/api/calendar")=>calendar::run(p,body,relay,h.port),
        _=>support::get(&h,&path,body,relay,&terms)
    }).await.unwrap_or(Err(IO));
    match r{Ok(v)=>(StatusCode::OK,Json(v)),Err(c)=>error(c)}
}
