use super::*;
use axum::extract::OriginalUri;
pub async fn write(State(h):State<Hub>,OriginalUri(uri):OriginalUri,Json(b):Json<V>)->(StatusCode,Json<V>){
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{
        return (StatusCode::SERVICE_UNAVAILABLE,Json(json!({"error":"PTY unavailable"})))
    };
    let manual=uri.path()=="/api/term/unread";
    match tokio::task::spawn_blocking(move||commit(terms,b,manual,h.bus)).await.unwrap_or(Err(500)){
        Ok(reply)=>(StatusCode::OK,Json(reply)),
        Err(code)=>{
            let message=match code{
                400=>"확인할 세션 정보가 올바르지 않습니다.",
                409=>"완료 상태가 바뀌었습니다. 세션을 다시 확인하세요.",
                _=>"읽음 상태를 저장하지 못했습니다."
            };
            (StatusCode::from_u16(code).unwrap(),Json(json!({"error":message})))
        }
    }
}
