use axum::{extract::Query, http::{HeaderMap, StatusCode}, Json};
use serde_json::{json, Value as V};
use std::collections::{HashMap, HashSet};

mod store;
pub(crate) mod folders;
mod attention;
pub(crate) mod usage;
pub(crate) use store::read as snapshot;
pub(crate) mod details;
mod view;
pub(crate) mod remote;
pub(crate) mod refs;
pub(crate) mod compare;
pub(crate) mod floorplan;
pub(crate) use compare::{candidate_directory,candidate_chat_directory,test_files};
mod links;
pub(crate) use links::record_terms;
mod edit;
mod settings;
mod git;
pub(crate) use git::git as git_command;
pub(crate) mod provider;
pub(crate) mod options;
pub(crate) mod plan;
pub(crate) fn existing(id:&str)->Option<V>{
    store::read()?.iter().find(|p|p["id"]==id).cloned()
}
pub(crate) use edit::{write,register,run::{start,bind,held::direct as direct_reply}};
enum Error { Invalid }
#[path="../hub-import/projects.rs"]
mod portable;

type Reply = (StatusCode, Json<V>);
type Params = HashMap<String, String>;

fn board(q: Params, live:bool, relay:Option<bool>) -> Option<V> {
    let rows = store::read()?;
    let board = q.get("board").map(String::as_str);
    let selected = match board {
        Some("") => rows.first().and_then(|r| r["id"].as_str()),
        id => id,
    };
    let catalog=crate::history::catalog::cached();
    let mut projects:Vec<_> = rows.iter().map(|row| {
        let detail=selected.is_none() || row["id"].as_str()==selected;
        if relay==Some(false){
            return if detail{remote::project(row,false)}else{remote::project(&view::summary(row),false)}
        }
        let mut out=if detail{row.clone()}else{view::summary(row)};
        links::overlay(&mut out,row,catalog.as_ref());
        if relay.is_some(){remote::project(&out,true)}else{out}
    }).collect();
    if relay!=Some(false){crate::history::cost::decorate(&mut projects);}
    let dir = std::env::current_dir().ok()?;
    let mut body = json!({"defaultCwd":dir.parent()?.join("projects"),
        "capabilities":{"readOnly":false,"liveSessions":live,"autopilot":live,"autoReview":live,"autoCloseDoneTerms":false,"stopProjectTerminals":false,"lifecycle":true,"resources":true}});
    body["projects"] = V::Array(projects);
    if let Some(full)=relay {
        body.as_object_mut()?.remove("defaultCwd");
        body["capabilities"]=json!({"readOnly":!full,"liveSessions":full&&live,
            "autopilot":false,"autoReview":full&&live,"autoCloseDoneTerms":false,"stopProjectTerminals":false,"lifecycle":full,"resources":false});
    }
    if let Some(prev) = q.get("rows") {
        let scope = match relay {Some(role)=>format!("remote-projects:{role}:{board:?}"),None=>format!("projects:{board:?}")};
        crate::desktop::rows::fields(&scope, &mut body, prev, vec!["projects".into()]);
    }
    Some(body)
}

pub async fn list(axum::extract::State(hub):axum::extract::State<crate::Hub>,h: HeaderMap, Query(q): Query<Params>) -> Reply {
    if !crate::sessions::local(&h) {
        return (StatusCode::FORBIDDEN, Json(json!({"error":"로컬에서만 프로젝트를 조회할 수 있습니다."})));
    }
    load(hub,q,None).await
}

pub(crate) async fn load(hub:crate::Hub,q:Params,relay:Option<bool>)->Reply {
    static LIMIT: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(2);
    if q.get("board").is_some_and(|id| id != "." && (id.len() > 80 ||
        !id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-'))) {
        return (StatusCode::BAD_REQUEST, Json(json!({"error":"프로젝트 ID를 확인하세요."})));
    }
    if let Ok(permit) = LIMIT.try_acquire() {
        if let Ok(Some(body)) = tokio::task::spawn_blocking(move || {
            let _permit = permit;
            board(q,hub.host.project,relay)
        }).await {
            return (StatusCode::OK, Json(body));
        }
    }
    (StatusCode::SERVICE_UNAVAILABLE, Json(json!({"code":"PROJECTS_UNAVAILABLE",
        "error":"프로젝트를 읽을 수 없습니다. 잠시 후 다시 시도하세요."})))
}
