use super::*;
use axum::{Router,extract::DefaultBodyLimit};
mod scope;
mod storage;
const LIMIT:usize=65536;
const MISSING:Fail=(Code::NOT_FOUND,"세션을 찾지 못했습니다.");
const STALE:Fail=(Code::CONFLICT,"세션이 변경되었습니다. 다시 여세요.");
fn fail((code,msg):Fail)->Reply{(code,Json(json!({"error":msg,"code":"CHECKLIST"})))}

pub(crate) fn routes()->Router<Hub>{
    let handler=axum::routing::get(
        |State(h):State<Hub>,headers:HeaderMap,OriginalUri(u):OriginalUri,Query(q):Query<Params>|async move{
            if !local(&headers){return fail(DENIED)}
            run(h,u.path(),q,None).await
        }).put(
        |State(h):State<Hub>,headers:HeaderMap,OriginalUri(u):OriginalUri,Query(q):Query<Params>,Json(b):Json<V>|async move{
            if !local(&headers){return fail(DENIED)}
            run(h,u.path(),q,Some(b)).await
        });
    Router::new().route("/api/sessions/{key}/checks",handler.layer(DefaultBodyLimit::max(LIMIT)))
}
pub(crate) async fn run(h:Hub,path:&str,q:Params,b:Option<V>)->Reply{
    static LOCK:Mutex<()>=Mutex::new(());
    let Some(raw)=path.strip_prefix("/api/sessions/").and_then(|v|v.strip_suffix("/checks"))
        .filter(|s|s.len()<=160)else{return fail(MISSING)};
    if b.as_ref().is_some_and(|v|serde_json::to_vec(v).map_or(true,|s|s.len()>LIMIT)){
        return fail((Code::PAYLOAD_TOO_LARGE,"목록 크기가 64KiB를 초과합니다."))
    }
    let key=raw.replace("%3A",":").replace("%3a",":");
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{return fail(IO)};
    let result=tokio::task::spawn_blocking(move||{
        let _lock=LOCK.lock().map_err(|_|IO)?;
        let (key,old)=scope::resolve(&key,&terms,q.get("generation"))?;
        let _claim=if let Some(id)=key.strip_prefix("session:").and_then(|v|v.split_once(':')).map(|v|v.1){
            Some(erase::claim(id).ok_or(STALE)?)
        }else{None};
        storage::handle(&key,old.as_deref(),b)
    }).await;
    match result{Ok(Ok(v))=>(Code::OK,Json(v)),Ok(Err(e))=>fail(e),_=>fail(IO)}
}
