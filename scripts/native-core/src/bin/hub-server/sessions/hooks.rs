use super::*;
use axum::{Router,routing::{get,post},extract::DefaultBodyLimit};
use crate::library::files;
use std::path::Path;
use tokio::task::spawn_blocking;
mod entry;
pub(crate) mod feed;
#[cfg(windows)]pub(crate) use feed::start;
mod journal;
mod claude;
pub(crate) use claude::configure;
mod install;
mod reporter;
pub(crate) use reporter::report;

fn answer(result:Result<V>)->Reply{
    match result{
        Ok(v)=>(Code::OK,Json(v)),
        Err((code,message))=>(code,Json(json!({"ok":false,"error":message})))
    }
}
pub(crate) fn routes()->Router<Hub>{
    Router::new().route("/api/hooks/snippet",get(snippet))
        .route("/ws/hooks",get(feed::open))
        .route("/ws/tool-activity",get(feed::open))
        .route("/api/hooks/event",post(record).layer(DefaultBodyLimit::max(524288)))
        .route("/api/hooks/install-claude",post(enable))
}
async fn snippet(headers:HeaderMap)->Reply{
    if !local(&headers){return answer(Err(DENIED))}
    answer(install::snippet())
}
async fn enable(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !local(&headers)||h.port!=7777||!b.as_object().is_some_and(|m|m.is_empty()){return answer(Err(DENIED))}
    answer(spawn_blocking(install::apply).await.unwrap_or(Err(IO)))
}
async fn record(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !local(&headers){return answer(Err(DENIED))}
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{return answer(Err(IO))};
    answer(spawn_blocking(move||{
        let tid=text(&b["termId"]);
        let sid=text(&b["sessionId"]);
        if tid.is_empty()&&sid.is_empty(){return Err(INVALID)}
        let mut found=terms.iter().filter(|t|t["exited"].is_null()&&
            (tid.is_empty()||t["id"]==tid)&&(sid.is_empty()||t["sessionId"]==sid));
        let term=found.next().ok_or(CONFLICT)?;
        if found.next().is_some()||!b["expectedStartedAt"].is_null()&&b["expectedStartedAt"]!=term["startedAt"]{return Err(CONFLICT)}
        let sid=text(&term["sessionId"]);
        if policy::read().ok_or(IO)?.hidden.contains(sid){return Err(DENIED)}
        let e=entry::parse(&b,text(&term["id"]),sid,&h.auth.token)?;
        let dir=std::env::current_dir().map_err(|_|IO)?.join("data/hooks");
        journal::append(&dir,&e)?;
        feed::publish(e.clone(),&term["startedAt"]);
        Ok(json!({"ok":true,"event":e}))
    }).await.unwrap_or(Err(IO)))
}
