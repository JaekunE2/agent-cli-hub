use crate::Hub;
use axum::{extract::{Query,State},http::{HeaderMap,StatusCode},Json};
use serde_json::{json,Value as V};
use std::collections::HashMap;
type Reply=(StatusCode,Json<V>);
pub async fn read(State(h):State<Hub>,Query(mut q):Query<HashMap<String,String>>)->Reply{
    q.retain(|k,_|matches!(k.as_str(),"id"|"expectedStartedAt"|"expectedSessionId"|"inputId"|"cursor"));
    forward(h,json!(q),false).await
}
pub async fn write(State(h):State<Hub>,headers:HeaderMap,Json(body):Json<V>)->Reply{
    if !crate::schedule_read::local(&headers){
        return (StatusCode::FORBIDDEN,Json(json!({"ok":false,"error":"Local access required"})))
    }
    input(h,body).await
}
pub(super) async fn input(h:Hub,body:V)->Reply{
    if body.as_object().is_none_or(|obj|obj.keys().any(|k|!matches!(k.as_str(),
        "id"|"data"|"expectedStartedAt"|"expectedSessionId"|"inputId"|"cols"|"rows"))){
        return (StatusCode::BAD_REQUEST,Json(json!({"ok":false,"error":"Invalid terminal input"})))
    }
    forward(h,body,true).await
}
async fn forward(h:Hub,body:V,write:bool)->Reply{
    let url=format!("http://127.0.0.1:{}/terminal-stream",h.host.port);
    let req=h.host.client.post(url).header("x-token",&h.auth.token).json(&json!({"body":body,"write":write}));
    if let Ok(response)=req.send().await{
        let status=response.status();
        if let Ok(reply)=response.json::<V>().await{return (status,Json(reply))}
    }
    (StatusCode::BAD_GATEWAY,Json(json!({"ok":false,"error":"PTY unavailable"})))
}
