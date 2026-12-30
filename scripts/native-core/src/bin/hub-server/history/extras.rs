use super::*;
use crate::Hub;
use axum::extract::{State,OriginalUri};
mod questions;
pub(crate) mod edits;
mod hooks;
mod activity;
pub(crate) mod native_activity;
mod scope;
mod children;
pub(super) use questions::Question;
pub(in crate::history) use activity::Activity;
type Fail=(StatusCode,&'static str);
type Result<T>=std::result::Result<T,Fail>;
const INVALID:Fail=(StatusCode::BAD_REQUEST,"대화 ID를 확인하세요.");
const MISSING:Fail=(StatusCode::NOT_FOUND,"대화 기록을 찾을 수 없습니다.");
const STALE:Fail=(StatusCode::CONFLICT,"세션 상태가 변경되었습니다. 다시 열어 주세요.");
const IO:Fail=(StatusCode::SERVICE_UNAVAILABLE,"세션을 불러오지 못했습니다.");
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn list(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn param<'a>(q:&'a Params,k:&str)->&'a str{q.get(k).map_or("",String::as_str)}
pub async fn get(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,Query(q):Query<Params>)->Reply{
    serve(h,uri.path(),q,!crate::schedule_read::local(&headers)).await
}
pub(crate) async fn serve(h:Hub,path:&str,q:Params,remote:bool)->Reply{
    let path=path.to_owned();
    let need=!param(&q,"termId").is_empty()||path.starts_with("/api/session/");
    let terms=if need{
        match h.host.display(&h.auth.token).await{
            Ok((t,_))=>t,Err(_)=>return fail(IO)
        }
    }else{vec![]};
    match tokio::task::spawn_blocking(move||{
        let rules=policy::read().ok_or(IO)?;
        if path=="/api/transcript/questions"{return questions::read(&q,&rules,remote)}
        scope::read(&q,&rules,&terms,&path,remote)
    }).await.unwrap_or(Err(IO)){
        Ok(v)=>(StatusCode::OK,Json(v)),Err(e)=>fail(e)
    }
}
fn fail((code,msg):Fail)->Reply{(code,Json(json!({"ok":false,"error":msg})))}
