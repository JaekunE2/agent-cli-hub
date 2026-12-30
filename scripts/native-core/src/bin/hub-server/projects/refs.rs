use super::*;
use crate::{Hub,library::files};
use axum::{extract::{State,DefaultBodyLimit,OriginalUri},http::Method,routing::{get,post},Router,
    response::{IntoResponse,Response}};
use base64::{engine::general_purpose::STANDARD,Engine};
use std::{fs,path::{Path,PathBuf}};
mod scope;
mod store;
mod contract;
mod upload;
mod download;
mod relay;
mod prompt;
pub(crate) use relay::remote;
pub(super) use prompt::catalog;
pub(super) fn valid_filename(name:&str)->bool{scope::name(&json!(name)).is_ok()}
type Result<T>=std::result::Result<T,Reply>;
const MAX:usize=25*1024*1024;
fn s(v:&V)->&str{v.as_str().unwrap_or("")}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn err(code:StatusCode,msg:&str)->Reply{(code,Json(json!({"error":msg})))}
fn bad()->Reply{err(StatusCode::BAD_REQUEST,"프로젝트와 버전, 자료 이름을 확인하세요.")}
fn stale()->Reply{err(StatusCode::CONFLICT,"프로젝트, 명세 또는 참조 파일이 변경되었습니다. 다시 확인하세요.")}
fn denied()->Reply{err(StatusCode::FORBIDDEN,"이 자료는 공유할 수 없습니다.")}
fn large()->Reply{err(StatusCode::PAYLOAD_TOO_LARGE,"참조 파일이 허용 크기를 초과했습니다.")}
fn failure()->Reply{err(StatusCode::SERVICE_UNAVAILABLE,"참조 자료의 저장 경로와 권한을 확인하세요.")}
pub(super) fn routes()->Router<Hub>{
    Router::new().route("/api/projects/refs",get(read).post(local).delete(local).layer(DefaultBodyLimit::max(36*1024*1024)))
        .route("/api/projects/refs/file",get(read)).route("/api/projects/contract",post(local))
}
async fn read(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,Query(q):Query<Params>)->Response{
    if !crate::sessions::local(&headers){return denied().into_response()}
    dispatch(h,uri.path(),"GET",json!(q),false).await
}
async fn local(State(h):State<Hub>,headers:HeaderMap,method:Method,OriginalUri(uri):OriginalUri,Json(b):Json<V>)->Response{
    if !crate::sessions::local(&headers){return denied().into_response()}
    dispatch(h,uri.path(),method.as_str(),b,false).await
}
async fn dispatch(h:Hub,path:&str,method:&str,b:V,remote:bool)->Response{
    let (op,action)=(path.to_owned(),method.to_owned());
    tokio::task::spawn_blocking(move||store::handle(&h,&op,&action,&b,remote).unwrap_or_else(IntoResponse::into_response))
        .await.unwrap_or_else(|_|failure().into_response())
}
