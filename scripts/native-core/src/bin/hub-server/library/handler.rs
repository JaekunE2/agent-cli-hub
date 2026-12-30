use super::*;
use axum::response::{IntoResponse,Response};

fn reply(v:Output)->Response{
    match v{
        Ok(v)=>Json(v).into_response(),
        Err(error)=>(StatusCode::BAD_REQUEST,Json(json!({"error":error}))).into_response()
    }
}
pub(crate) async fn handle(State(h):State<crate::Hub>,headers:HeaderMap,Json(b):Json<Value>)->Response{
    if headers.get_all("x-hub-relay-role").iter().any(|s|s!="owner"){
        return (StatusCode::FORBIDDEN,Json(json!({"error":"공용 위키는 인증된 Hub에서만 사용할 수 있습니다."}))).into_response()
    }
    let local=crate::sessions::local(&headers);
    if matches!(text(&b["action"]),"clip"|"ocr"){return reply(import::run(b).await)}
    if b["action"]=="original"{
        let guard=GATE.lock().await;
        return match tokio::task::spawn_blocking(move||{
            let _guard=guard;
            original::read(&b,&h.auth.token)
        }).await{
            Ok(Ok(data))=>([("content-type","application/octet-stream"),("content-disposition","attachment"),
                ("x-content-type-options","nosniff"),("cache-control","no-store")],data).into_response(),
            Ok(Err(error))=>reply(Err(error)),
            _=>reply(Err(BAD.into()))
        }
    }
    json(h,b,local).await.into_response()
}
pub(super) async fn json(h:crate::Hub,b:Value,local:bool)->(StatusCode,Json<Value>){
    let guard=GATE.lock().await;
    let wake=b["action"]=="jobs"&&matches!(b["mode"].as_str(),Some("enqueue"|"retry"));
    let hub=h.clone();
    match tokio::task::spawn_blocking(move||{
        let _guard=guard;
        run(&b,local,&h.auth.token)
    }).await{
        Ok(Ok(v))=>{if wake{jobs::wake(hub)}(StatusCode::OK,Json(v))},
        Ok(Err(error))=>(StatusCode::BAD_REQUEST,Json(json!({"error":error}))),
        Err(_)=>(StatusCode::SERVICE_UNAVAILABLE,Json(json!({"error":BAD})))
    }
}
