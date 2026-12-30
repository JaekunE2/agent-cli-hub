use super::*;
use std::sync::Arc;
mod claim;
pub(in crate::projects) mod integrate;
mod target;
mod batches;
mod evidence;
pub(super) mod early;
mod verdict;
mod prompt;
mod engine;
mod finish;
mod state;
pub(super) use state::{trigger,interrupt};
struct Job{who:V,p:V,j:usize,force:bool}
fn ok(v:V)->Reply{(StatusCode::OK,Json(v))}
fn changed()->Reply{conflict("검토 중 대상 파일 또는 검증 조건이 달라졌습니다. 다시 검토하세요.")}
pub(crate) async fn local(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return deny((StatusCode::FORBIDDEN,"허브 PC에서 검토 요청을 확인하세요."))}
    review_task(h,b,false).await
}
pub(crate) async fn review_task(h:Hub,b:V,_remote:bool)->Reply{
    if !b.as_object().is_some_and(|m|m.iter().all(|(k,v)|match k.as_str(){
        "projectId"|"taskId"=>v.as_str().is_some_and(|id|!id.is_empty()&&id.len()<=128&&!id.chars().any(char::is_control)),
        "resolveMerge"=>v.as_str().is_some_and(|s|s.len()==36)&&b["retryMerge"]==true&&b.get("confirmMerge").is_none(),
        "mergeTaskIds"=>b["retryMerge"]==true&&b.get("confirmMerge").is_none()&&b.get("resolveMerge").is_none()&&
            v.as_array().is_some_and(|a|(2..=6).contains(&a.len())&&a.first()==b.get("taskId")&&
                a.iter().all(|v|v.as_str().is_some_and(|id|!id.is_empty()&&id.len()<=128&&!id.chars().any(char::is_control)))),
        "confirmMerge"=>v.as_str().is_some_and(|s|s.len()==36)&&b["retryMerge"]==true,
        "async"|"force"|"retryMerge"=>v.is_boolean(),_=>false
    }))||!b["projectId"].is_string()||!b["taskId"].is_string(){return deny(INVALID)}
    if b["retryMerge"]==true{return integrate::request(h,b,_remote).await}
    tokio::spawn(submit(h,b)).await.unwrap_or_else(|_|deny(IO))
}
async fn submit(h:Hub,b:V)->Reply{
    let hub=h.clone();
    let Some(work_guard)=crate::activity::begin(&h,"자동 실행·검토")else{return deny(IO)};
    let background=b["async"]==true;
    let job=match spawn_blocking(move||claim::begin(&hub,&b)).await{
        Ok(Ok(Some(v)))=>Arc::new(v),
        Ok(Ok(None))=>return ok(json!({"ok":true,"skipped":true,"started":[]})),
        Ok(Err(e))=>return e,
        Err(_)=>return deny(IO)
    };
    let work=tokio::spawn(async move{
        let _lease=work_guard;
        let result=tokio::spawn(engine::run(h.clone(),job.clone())).await.unwrap_or_else(|_|Err(deny(IO)));
        let copy=job.clone();
        let h2=h.clone();
        match spawn_blocking(move||finish::apply(&h2,&copy,result)).await{
            Ok(Ok(v))=>ok(v),
            _=>{
                let _=spawn_blocking(move||interrupt(&h,&job.who)).await;
                deny(IO)
            }
        }
    });
    if background{return ok(json!({"ok":true,"queued":true}))}
    work.await.unwrap_or_else(|_|deny(IO))
}
