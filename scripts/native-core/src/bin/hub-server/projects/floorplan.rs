use super::*;
use crate::{Hub,library::files,redaction::clean,git_review::forge_git as git};
use axum::{Router,extract::{State,OriginalUri,DefaultBodyLimit},routing::{get,post},response::{Response,IntoResponse}};
use std::{path::{Path,PathBuf},sync::LazyLock};
use tokio::task::spawn_blocking;
mod scope;
mod scan;
mod diagram;
mod report;
mod serve;
type Check<T>=std::result::Result<T,Reply>;
fn s(v:&V)->&str{v.as_str().unwrap_or("")}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn error(status:StatusCode,reason:&str)->Reply{(status,Json(json!({"error":reason})))}
fn denied()->Reply{error(StatusCode::FORBIDDEN,"현재 연결에서 이 작업 폴더를 열 수 없습니다.")}
fn missing()->Reply{error(StatusCode::NOT_FOUND,"등록된 프로젝트 또는 파일을 찾을 수 없습니다.")}
fn invalid()->Reply{error(StatusCode::BAD_REQUEST,"프로젝트와 버전, 작업 폴더를 확인하세요.")}
fn failed()->Reply{error(StatusCode::CONFLICT,"분석 중 작업 폴더 또는 파일이 변경되었습니다. 다시 확인하세요.")}
fn ok(v:V)->Reply{(StatusCode::OK,Json(v))}
pub(super) fn routes()->Router<Hub>{
    Router::new().route("/api/projects/floorplan",get(local))
        .route("/api/projects/floorplan/diagram",get(serve::get).post(serve::post))
        .route("/api/projects/floorplan/report",post(serve::post))
        .layer(DefaultBodyLimit::max(1024*1024))
}
async fn local(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !crate::sessions::local(&headers){return denied()}
    read(h,q,false).await
}
pub(crate) async fn remote(h:Hub,q:Params)->Reply{
    if q.get("id").is_none_or(|v|v.is_empty())||q.keys().any(|k|!matches!(k.as_str(),"id"|"version"|"full")){return denied()}
    read(h,q,true).await
}
async fn read(h:Hub,q:Params,remote:bool)->Reply{
    let full=q.get("full").is_some_and(|v|v=="1");
    spawn_blocking(move||{
        let target=scope::select(&q,&V::Null,&[],false)?;
        let mut fp=scan::build(&target,full,&h.auth.token,|_,_|{})?;
        if remote{fp["rootDir"]=json!("");}
        Ok(ok(json!({"ok":true,"floorplan":fp})))
    }).await.unwrap_or_else(|_|Err(failed())).unwrap_or_else(|e|e)
}
