use super::*;
use crate::{Hub,library::files,schedule::storage::digest,sessions::disk::File};
use axum::{Router,routing::get,extract::{State,DefaultBodyLimit}};
use std::{path::{Path,PathBuf},sync::{Arc,LazyLock,Mutex}};
use tokio::task::spawn_blocking;
use scope::Scope;
use view::pick;
use crate::git_review::forge_git as git;
mod scope;
mod directory;
pub(crate) use directory::{candidate_directory,candidate_chat_directory};
mod targets;
mod record;
mod repo;
pub(crate) use repo::test_files;
pub(super) fn integration_source(cwd:&str,commit:&str,dir:&Path)->Checked<()>{repo::snapshot(cwd,commit,dir)}
mod service;
mod check;
mod screen;
mod worker;
type Checked<T>=Result<T,Reply>;
fn err(code:StatusCode,msg:&str)->Reply{(code,Json(json!({"error":msg})))}
fn bad()->Reply{err(StatusCode::BAD_REQUEST,"후보, 작업 범위와 공통 테스트 파일을 확인하세요.")}
fn missing()->Reply{err(StatusCode::NOT_FOUND,"비교할 작업을 찾을 수 없습니다.")}
fn stale()->Reply{err(StatusCode::CONFLICT,"비교 실행, 작업 폴더 또는 검증된 커밋이 변경되었습니다. 다시 열어 확인하세요.")}
fn denied()->Reply{err(StatusCode::FORBIDDEN,"허브 PC의 신뢰된 작업 폴더에서 비교하세요.")}
fn unavailable()->Reply{err(StatusCode::SERVICE_UNAVAILABLE,"후보 실행 또는 저장 경로를 확인하세요.")}
fn now()->u64{crate::usage::millis() as u64}
fn key()->Checked<String>{crate::schedule_write::new_uuid().map_err(|_|unavailable())}
fn s(v:&V)->&str{v.as_str().unwrap_or("")}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn ok(v:V)->Reply{(StatusCode::OK,Json(v))}
pub(super) fn routes()->Router<Hub>{
    Router::new().route("/api/projects/candidates",get(read).post(post).layer(DefaultBodyLimit::max(128000)))
}
async fn read(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !crate::sessions::local(&headers){return denied()}
    service::run(h,q,None,false).await.unwrap_or_else(|e|e)
}
async fn post(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return denied()}
    tokio::spawn(service::run(h,q,Some(b),false)).await.unwrap_or_else(|_|Err(unavailable())).unwrap_or_else(|e|e)
}
pub(crate) async fn remote(h:Hub,q:Params)->Reply{
    if q.keys().any(|k|!matches!(k.as_str(),"project"|"task"|"tests")){return denied()}
    service::run(h,q,None,true).await.unwrap_or_else(|e|e)
}
