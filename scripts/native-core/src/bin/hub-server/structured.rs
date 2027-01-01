use axum::{extract::{State,Query}, http::{HeaderMap,StatusCode as Code}, routing::get, Json,Router};
use crate::{Hub,local_llm::{registry,settings,network,tool_args},sessions::disk::File};
use std::{collections::HashMap, path::{Path,PathBuf}, sync::{Arc,LazyLock,Mutex},time::Duration};
use serde_json::{Value as V,json};
use tokio::{sync::watch,task::spawn_blocking};
mod disk;
pub(crate) use disk::{local_record,valid_id,exists as visible};
pub(crate) fn directory(id:&str)->Option<V>{
    let (_,mut doc)=disk::visible(id).ok()?;
    Some(doc["cwd"].take())
}
pub(crate) fn artifact_messages(id:&str)->Option<V>{
    let (_,mut doc)=disk::visible(id).ok()?;
    let rows=doc["messages"].as_array_mut()?;
    let base=rows.len().saturating_sub(120);
    let messages=rows.split_off(base);
    Some(json!({"agent":doc["agent"],"cwd":doc["cwd"],"messages":messages,"base":base}))
}
pub(crate) fn pending_answer(id:&str)->Option<bool>{
    if !valid_id(id){return Some(false)}
    let (_,doc)=disk::load(id).ok()?;
    Some(!rows(&doc["pendingQuestions"]).is_empty())
}
mod view;
pub(crate) fn removed(id:&str){view::notify(id.to_owned())}
mod delivery;
mod images;
mod runtime;
pub(crate) use runtime::project_states;
pub(crate) mod notice;
mod provider;
mod tools;
mod input;
mod config;
mod cli;
pub(crate) mod task;
pub(crate) use cli::failure::cli_failure;
mod direct;
mod cross_review;
mod sandbox;
pub(crate) use cross_review::reviewer;
pub(crate) use direct::record_review;
mod activity;
mod project;
pub(crate) use project::{project_chat,project_receipt,held};
mod questions;
pub(crate) use activity::project_activity;
pub(crate) mod search;
pub(crate) mod handoff;
pub(crate) use direct::{sidechat,add_direct_status,attach_direct,meeting,cooperate};

type Params = HashMap<String,String>;
type Reply = (Code,Json<V>);
type Fail = (Code,&'static str);
type Result<T> = std::result::Result<T,Fail>;
const IO: Fail = (Code::SERVICE_UNAVAILABLE,"구조화 대화 저장소를 확인하세요.");
const MISSING: Fail = (Code::NOT_FOUND,"구조화 채팅을 찾을 수 없습니다.");
const CONFLICT: Fail = (Code::CONFLICT,"대화가 갱신됐습니다. 현재 작업을 확인하세요.");
const UNSUPPORTED: Fail = (Code::BAD_REQUEST,"지원하지 않는 실행 방식입니다. 등록된 로컬 LLM 또는 CLI 계정을 선택하세요.");
fn bad(msg: &'static str) -> Fail { (Code::BAD_REQUEST,msg) }
fn text(v: &V) -> &str { v.as_str().unwrap_or_default() }
fn rows(v: &V) -> &[V] { v.as_array().map_or(&[],Vec::as_slice) }
fn num(v: &V) -> u64 { v.as_u64().unwrap_or_default() }
fn uuid() -> Result<String> { crate::schedule_write::new_uuid().map_err(|_|IO) }
fn now() -> u64 { crate::usage::millis() as u64 }

pub(crate) fn routes() -> Router<Hub> {
    Router::new().merge(sandbox::routes()).merge(direct::routes()).route("/api/search",get(search::get))
        .route("/api/git/cross-review",axum::routing::post(cross_review::post))
        .route("/api/chat/handoff",axum::routing::post(handoff::post))
        .route("/api/structured-chat/code-mode",axum::routing::post(tools::code_mode::post)
            .layer(axum::extract::DefaultBodyLimit::max(tools::risk::DEFAULT_MAX_REQUEST_BYTES)))
        .route("/api/structured-chat",get(
        |State(h): State<Hub>,Query(q): Query<Params>,headers:HeaderMap|
            run(h,q,None,!crate::sessions::local(&headers)))
        .post(|State(h): State<Hub>,Query(q): Query<Params>,headers:HeaderMap,Json(b):Json<V>|
            run(h,q,Some(b),!crate::sessions::local(&headers))))
}

pub(crate) async fn run(h: Hub,mut q: Params,b: Option<V>,remote: bool) -> Reply {
    if remote {q.insert("_remoteView".into(),"1".into());} else {q.remove("_remoteView");}
    let result = match b {
        Some(v) => input::post(h,q,v,remote).await,
        None => view::get(q,remote).await.map(|v|(Code::OK,v)),
    };
    match result {
        Ok((code,mut v)) => {
            if remote {
                if v["prompt"]["localOnly"]==true {v["prompt"]=V::Null}
                if let Some(row)=v.as_object_mut(){
                    for key in ["canReviewEdits","allowFileChanges","canReviewCommands","allowHostCommands"]{row.remove(key);}
                }
            }
            (code,Json(v))
        },
        Err((code,msg)) => (code,Json(json!({"error":msg}))),
    }
}
