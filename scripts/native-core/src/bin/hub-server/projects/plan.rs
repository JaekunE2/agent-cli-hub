use super::*;
use crate::{Hub,library::files,redaction::clean};
use axum::{extract::{State,OriginalUri},routing::{get,post},Router};
use std::sync::{Arc,Mutex,atomic::{AtomicBool,Ordering}};
mod state;
pub(crate) mod requests;
pub(super) mod collab;
pub(crate) use collab::handle as collab;
pub(crate) use super::edit::run::{recover,api_finished,remove,observe,improvement};
pub(super) mod harness;
mod inspect;
pub(in crate::projects) use inspect::identity as worktree_identity;
mod forge;
pub(crate) use forge::{forge_read,start_forge,gitlab_session,forge_scope,forge_events};
pub(crate) use inspect::inspect;
pub(super) mod snapshot;
pub(crate) use snapshot::confirmed_versions;
pub(super) mod leader;
pub(crate) use leader::{handle as leader,relay as remote_leader};
mod wire;
pub(crate) use wire::{prepare_chat,expand_chat};
pub(super) use wire::project as project_prompt;
pub(super) mod choices;
mod build;
mod planner;
mod response;
mod schema;
mod prompt;
pub(crate) mod local_api;
pub(crate) use super::edit::run::review::review_task;
type Result<T>=std::result::Result<T,Reply>;
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn fail(code:StatusCode,msg:&str)->Reply{(code,Json(json!({"error":msg})))}
fn bad()->Reply{fail(StatusCode::BAD_REQUEST,"프로젝트 이름, 목표, 작업 폴더와 실행 설정을 확인하세요.")}
fn deny()->Reply{fail(StatusCode::FORBIDDEN,"허브 PC에서 설계 설정을 확인하세요.")}
fn stale()->Reply{fail(StatusCode::CONFLICT,"프로젝트 또는 설계 실행기가 변경되었습니다. 다시 열어 주세요.")}
fn cancelled()->Reply{fail(StatusCode::CONFLICT,"작업 계획 생성을 취소했습니다.")}
fn ok(v:V)->Reply{(StatusCode::OK,Json(v))}

pub(crate) fn routes()->Router<Hub>{
    collab::routes().merge(super::floorplan::routes()).merge(super::refs::routes()).merge(super::compare::routes()).merge(harness::routes()).merge(snapshot::routes()).merge(forge::routes()).merge(inspect::routes()).route("/api/projects/remove",axum::routing::delete(remove))
        .route("/api/projects/plan/status",get(|headers:HeaderMap|async move{
        if crate::sessions::local(&headers){state::status(false)}else{deny()}
    })).route("/api/projects/plan",post(local))
        .route("/api/projects/plan/cancel",post(local))
        .route("/api/projects/autopilot/complete",post(super::edit::run::review::local))
        .route("/api/projects/improvement",post(|State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>|async move{
            if !crate::sessions::local(&headers){return deny()}
            improvement(h,b,false).await
        }))
        .route("/api/projects/subtasks",post(local))
}
async fn local(State(h):State<Hub>,OriginalUri(uri):OriginalUri,headers:HeaderMap,Query(q):Query<Params>,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return deny()}
    if uri.path().ends_with("/cancel"){return request(h,uri.path(),b,false).await}
    requests::post(h,uri.path(),q,b,None).await
}
pub(crate) async fn remote(h:Hub,path:&str,mut b:V)->Reply{
    if path=="/api/projects/plan/status"{return state::status(true)}
    if text(&b["projectId"]).is_empty()||["cwd","account","execution","serverId","serviceTier","apiExecution","env","path"]
        .iter().any(|k|b.get(*k).is_some_and(|v|!v.is_null()&&v!=""))||
        crate::library::remote::redact(&mut b,&h.auth.token){return deny()}
    let auth=h.auth.clone();
    let (code,Json(mut v))=request(h,path,b,true).await;
    crate::library::remote::redact(&mut v,&auth.token);
    (code,Json(v))
}
use state::request;
