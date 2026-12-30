use crate::gateway::Host;
use axum::{
    body::to_bytes,
    extract::{Query, Request, State},
    http::StatusCode,
    middleware::Next,
    response::{IntoResponse, Response},
};
use std::{collections::HashMap, time::Duration};
use subtle::ConstantTimeEq;

pub type Params = HashMap<String, String>;

pub fn failure(code: StatusCode) -> Response {
    (
        code,
        axum::Json(serde_json::json!({"error":code.canonical_reason()})),
    )
        .into_response()
}

pub async fn auth(
    State(host): State<Host>,
    Query(q): Query<Params>,
    req: Request,
    next: Next,
) -> Response {
    let h = req.headers();
    let token = h
        .get("x-token")
        .map(|s| s.as_bytes())
        .or_else(|| q.get("t").map(|s| s.as_bytes()))
        .unwrap_or_default();
    if h.contains_key("origin")
        || h.get_all("x-token").iter().count() > 1
        || !bool::from(token.ct_eq(host.token.as_bytes()))
    {
        return failure(StatusCode::UNAUTHORIZED);
    }
    next.run(req).await
}

pub async fn request(State(host): State<Host>, Query(q): Query<Params>, req: Request) -> Response {
    let path = req.uri().path().to_owned();
    let payload = if path == "/buf" {
        serde_json::json!({"id":q.get("id")}).to_string()
    } else if path == "/info" {
        if let Some(id)=q.get("health") {
            serde_json::json!({"health":true,"id":id}).to_string()
        } else if q.get("display").is_some_and(|s| s == "1") {
            serde_json::json!({"display":true,"git":q.get("git").is_some_and(|s|s=="1"),"folders":q.get("folders").is_some_and(|s|s=="1")}).to_string()
        } else {
            "{}".into()
        }
    } else {
        match tokio::time::timeout(
            Duration::from_secs(15),
            to_bytes(req.into_body(), 8 * 1024 * 1024),
        )
        .await
        {
            Err(_) => return failure(StatusCode::REQUEST_TIMEOUT),
            Ok(Err(_)) => return failure(StatusCode::PAYLOAD_TOO_LARGE),
            Ok(Ok(bytes)) => match String::from_utf8(bytes.to_vec()) {
                Ok(s) => s,
                Err(_) => return failure(StatusCode::BAD_REQUEST),
            },
        }
    };
    if let Ok(reply) = host.dispatch(format!("{path}\n{payload}"))
        .await
    {
        if let Some((s, data)) = reply.split_once('\n') {
            if let Ok(code) = StatusCode::from_bytes(s.as_bytes()) {
                return (
                    code,
                    [("content-type", "application/json; charset=utf-8")],
                    data.to_owned(),
                )
                    .into_response();
            }
        }
    }
    failure(StatusCode::SERVICE_UNAVAILABLE)
}
