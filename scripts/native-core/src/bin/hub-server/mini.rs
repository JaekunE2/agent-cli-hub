use axum::{Json,http::StatusCode as Code};
use serde_json::{Value as V,json};
use crate::sessions::disk::File;
use std::sync::Mutex;

static LOCK:Mutex<()>=Mutex::new(());
pub async fn sync(Json(request):Json<V>)->(Code,Json<V>){
    let result=tokio::task::spawn_blocking(move||apply(&request)).await;
    match result{
        Ok(Ok(data))=>(Code::OK,Json(data)),
        Ok(Err(code))=>(code,Json(json!({"error":"메모 동기화 요청을 확인하세요."}))),
        Err(_)=>(Code::SERVICE_UNAVAILABLE,Json(json!({"error":"저장소를 확인하세요."})))
    }
}
fn apply(req:&V)->Result<V,Code>{
    let bad=Code::BAD_REQUEST;
    let io=Code::SERVICE_UNAVAILABLE;
    let id=req["id"].as_str().filter(|s|s.len()==64&&s.bytes().all(|b|b.is_ascii_hexdigit())).ok_or(bad)?;
    let _guard=LOCK.lock().map_err(|_|io)?;
    let file=File::open(format!("data/mini-{id}.json")).map_err(|_|io)?;
    let current=file.read().map_err(|_|io)?.unwrap_or(json!({"version":0}));
    let v=current["version"].as_u64().ok_or(io)?;
    if let Some(data)=req.get("data"){
        let blob=data.as_str().filter(|s|(40..=350000).contains(&s.len())&&s.bytes().all(|b|
            b.is_ascii_alphanumeric()||b"+/=".contains(&b))).ok_or(bad)?;
        if req["version"].as_u64()!=Some(v){return Ok(json!({"conflict":true,"version":v}))}
        let next=json!({"version":v.checked_add(1).ok_or(io)?,"data":blob});
        file.save(&next).map_err(|_|io)?;
        return Ok(json!({"version":next["version"]}))
    }
    if req["version"].as_u64()==Some(v){return Ok(json!({"version":v}))}
    Ok(current)
}
