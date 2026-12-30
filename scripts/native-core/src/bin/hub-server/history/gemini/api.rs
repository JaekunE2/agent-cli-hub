use super::*;
use axum::{Json,extract::{Query,State,Request},http::{HeaderMap,StatusCode as Code},
    response::{IntoResponse,Response}};
use crate::{Hub,library::files as checked,sessions::disk::File};
use std::{collections::HashMap,sync::{LazyLock,Mutex},time::{Instant,Duration}};
use tokio::task::spawn_blocking;
mod account;
mod record;
mod transport;
mod images;
mod write;
type Reply = (Code,Json<V>);
type Fail = (Code,&'static str);
type Result<T> = std::result::Result<T,Fail>;
const IO:Fail = (Code::SERVICE_UNAVAILABLE,"Gemini 대화 저장소를 확인하세요.");
const MISSING:Fail = (Code::NOT_FOUND,"Gemini API 대화를 찾을 수 없습니다.");
const LOCAL:Fail = (Code::FORBIDDEN,"허브 PC에서 직접 요청하세요.");
const MODEL:&str = "gemini-3.5-flash-lite";
fn bad(msg: &'static str) -> Fail {(Code::BAD_REQUEST,msg)}
fn text(v:&V)->&str {v.as_str().unwrap_or_default()}
fn rows(v:&V)->&[V] {v.as_array().map_or(&[],Vec::as_slice)}
fn fail((code,msg):Fail)->Reply {(code,Json(json!({"error":msg})))}

pub(crate) async fn get(headers: HeaderMap,Query(q):Query<Params>) -> Response {
    if !crate::sessions::local(&headers) {
        return crate::history::gemini_get(headers,Query(q)).await.into_response()
    }
    match read(headers,q).await {
        Ok(v)=>v,
        Err(e)=>fail(e).into_response(),
    }
}

async fn read(headers: HeaderMap,q:Params) -> Result<Response> {
    if q.contains_key("image") {
        return spawn_blocking(move||images::preview(q)).await.map_err(|_| IO)?
    }
    if let Some(account) = q.get("account") {
        return Ok(Json(json!({"models":account::models(account.clone()).await?})).into_response())
    }
    let (code,Json(mut v)) = crate::history::gemini_get(headers,Query(q.clone())).await;
    if code==Code::NOT_FOUND {
        if let Some(id)=q.get("id").cloned() {
            if let Ok(Ok(doc))=spawn_blocking(move||record::moved(&id)).await {return Ok(Json(doc).into_response())}
        }
    }
    if code.is_success() {
        v = spawn_blocking(move||record::decorate(v,q)).await.map_err(|_| IO)??;
    }
    Ok((code,Json(v)).into_response())
}

pub(crate) async fn post(State(h): State<Hub>,req: Request) -> Reply {
    if !crate::sessions::local(req.headers()) {return fail(LOCAL)}
    match write::request(h,req).await {
        Ok((code,v))=>(code,Json(v)),
        Err(e)=>fail(e),
    }
}
