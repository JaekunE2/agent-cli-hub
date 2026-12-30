use super::*;
use axum::response::{Response,IntoResponse};
fn miss()->Reply{(Code::NOT_FOUND,Json(json!({"ok":false,"error":"연결된 창 목록을 다시 여세요."})))}
pub(super) async fn focus(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return denied()}
    let Some(pid)=b["pid"].as_u64().and_then(|n|u32::try_from(n).ok())else{return miss()};
    let hwnd=b["hwnd"].as_u64().and_then(|n|usize::try_from(n).ok());
    if hwnd.is_none()&&uri.path()!="/api/console/focus"{return miss()}
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{return offline()};
    let found=spawn_blocking(move||registry::lookup(pid,hwnd,&terms).is_some_and(|raw|native::focus(raw,pid))).await;
    if found.unwrap_or(false){done(json!({"ok":true}))}else{miss()}
}
pub(super) async fn shot(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Response{
    static CAPTURE:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    if !sessions::local(&headers){return denied().into_response()}
    let (Some(pid),Some(raw))=(q.get("pid").and_then(|v|v.parse::<u32>().ok()),
        q.get("hwnd").and_then(|v|v.parse::<usize>().ok()))else{return miss().into_response()};
    let Ok(permit)=CAPTURE.try_acquire()else{return skip("창 미리보기를 준비 중입니다.").into_response()};
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{return offline().into_response()};
    let task=spawn_blocking(move||{
        let _g=permit;
        let id=registry::lookup(pid,Some(raw),&terms)?;
        let width=q.get("w").and_then(|v|v.parse().ok()).unwrap_or(900);
        let old=headers.get("if-none-match").and_then(|v|v.to_str().ok()).unwrap_or("");
        native::shot(id,pid,width,old)
    });
    tokio::time::timeout(std::time::Duration::from_secs(5),task).await.ok()
        .and_then(|r|r.ok()).flatten().unwrap_or_else(||miss().into_response())
}
