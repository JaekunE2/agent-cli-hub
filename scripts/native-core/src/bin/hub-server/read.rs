use crate::Hub;
use axum::{extract::{State,Query},http::StatusCode,Json};
use std::collections::HashMap;
use serde_json::{Value,json};

pub async fn screen(State(h):State<Hub>, Query(mut q):Query<HashMap<String,String>>)
    ->(StatusCode,Json<Value>){
    q.retain(|key,_|matches!(key.as_str(),"id"|"expectedStartedAt"|"expectedSessionId"|"expectedConsolePid"|"lines"|"input"|"bind"));
    let mut url=reqwest::Url::parse(&format!("http://127.0.0.1:{}/screen",h.host.port)).unwrap();
    url.query_pairs_mut().extend_pairs(q);
    let request=h.host.client.get(url).header("x-token",&h.auth.token);
    if let Ok(reply)=request.send().await{
        let status=reply.status();
        if let Ok(body)=reply.json::<Value>().await{return (status,Json(body))}
    }
    (StatusCode::BAD_GATEWAY,Json(json!({"ok":false,"error":"PTY unavailable"})))
}
