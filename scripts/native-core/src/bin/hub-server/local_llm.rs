use axum::{extract::Query, http::{HeaderMap, StatusCode as Code}, routing::get, Json, Router};
use crate::sessions::disk::File;
use serde_json::{json, Value as V};
use std::collections::HashMap;

pub(crate) mod registry;
pub(crate) mod network;
pub(crate) mod settings;
mod compatibility;
mod tools;
pub(crate) use registry::available;
pub(crate) mod tool_args;

type Params = HashMap<String, String>;
type Reply = (Code, Json<V>);
type Fail = (Code, &'static str);
type Result<T> = std::result::Result<T, Fail>;
const IO: Fail = (Code::SERVICE_UNAVAILABLE, "로컬 LLM 설정 파일을 확인하세요. 기존 데이터를 유지했습니다.");
const UNKNOWN: Fail = bad("등록한 서버를 찾을 수 없습니다.");
const INVALID: Fail = bad("서버와 모델을 확인하세요.");
const fn bad(msg: &'static str) -> Fail { (Code::BAD_REQUEST, msg) }
fn text(v: &V) -> &str { v.as_str().unwrap_or_default() }
fn rows(v: &V) -> &[V] { v.as_array().map_or(&[], Vec::as_slice) }

pub(crate) fn routes() -> Router<crate::Hub> {
    let _=registry::public();
    Router::new().route("/api/local-llm/tools",get(tools::list))
        .route("/api/local-llm/settings", get(|h:HeaderMap,Query(q): Query<Params>| run(q,None,!crate::sessions::local(&h)))
        .post(|h: HeaderMap, Json(b): Json<V>| run(Params::new(),Some(b),!crate::sessions::local(&h))))
        .route("/api/local-llm/servers", get(|h:HeaderMap,Query(q): Query<Params>| run(q,None,!crate::sessions::local(&h)))
        .post(|h: HeaderMap, Json(b): Json<V>| run(Params::new(),Some(b),!crate::sessions::local(&h))))
}

pub(crate) async fn run(q: Params, b: Option<V>, remote: bool) -> Reply {
    match request(q,b,remote).await {
        Ok(mut v) => {
            if !remote&&v["toolPolicy"].is_object(){v["toolPolicy"]["catalog"]=json!(true)}
            (Code::OK,Json(v))
        },
        Err((code,msg)) => (code, Json(json!({"error":msg}))),
    }
}

async fn request(q: Params, b: Option<V>, remote: bool) -> Result<V> {
    if let Some(input) = b {
        match text(&input["action"]) {
            "compatibility" if remote => return Err((Code::FORBIDDEN, "호환성 검사는 Hub가 설치된 PC에서 시작하세요.")),
            "compatibility" => return compatibility::inspect(&input).await,
            _ => return settings::change(input).await,
        }
    }
    if q.contains_key("model") || q.contains_key("models") {
        let id = q.get("server").map_or("", String::as_str);
        let server = registry::get(if id.is_empty() { "default" } else { id }).await?;
        if let Some(model) = q.get("model") {
            return network::efforts(&server,model).await
        }
        return network::models(&server).await
    }
    tokio::task::spawn_blocking(settings::view).await.map_err(|_| IO)?
}
