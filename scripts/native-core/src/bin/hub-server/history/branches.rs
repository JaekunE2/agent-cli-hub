use super::{Source,V,json,StatusCode,HeaderMap,Json,Reply};
use crate::{Hub,sessions,library::files as paths};
use axum::extract::{State,OriginalUri};
use std::path::PathBuf;
use tokio::task::spawn_blocking;
mod input;
mod source;
mod edit;
mod copy;
mod records;
pub(crate) mod recovery;
mod plan;
mod dispatch;
mod operation;
mod work;
use input::Input;
use source::Snapshot;
type Result<T>=std::result::Result<T,Reply>;
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn clean(v:&str,n:usize)->String{v.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(n).collect()}
fn fail(msg:&str)->Reply{(StatusCode::CONFLICT,Json(json!({"ok":false,"error":msg,"delivery":"not-sent"})))}
fn stale()->Reply{fail("선택한 대화가 바뀌었거나 원본을 확인할 수 없습니다. 다시 열어 확인하세요.")}
fn uuid()->Result<String>{crate::schedule_write::new_uuid().map_err(|_|stale())}
async fn rollback(h:&Hub,mut error:Reply,work:Option<crate::launch::isolation::Ticket>)->Reply{
    if let Some(t)=work{
        let branch=t.branch.clone();
        if t.rollback(h).await.is_none(){
            error.1.0["isolatedBranch"]=branch.into();
            error.1.0["error"]="변경이 있거나 사용 중인 격리 폴더를 보존했습니다. 분기 상태를 확인하세요.".into();
        }
    }
    error
}
pub(crate) async fn post(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return (StatusCode::FORBIDDEN,Json(json!({"error":"Local access required"})))}
    run(h,uri.path().ends_with("/edit"),b,false).await
}
pub(crate) async fn run(h:Hub,edit:bool,b:V,remote:bool)->Reply{
    match tokio::spawn(async move{
        let answer=operation::apply(&h,Input::parse(edit,b,remote)?,remote).await?;
        for name in ["overview","recent"]{crate::events::publish(&h.bus,name,&json!({}))}
        Ok::<_,Reply>(answer)
    }).await{
        Ok(Ok(v))=>(StatusCode::OK,Json(v)),
        Ok(Err(e))=>e,
        Err(_)=>(StatusCode::SERVICE_UNAVAILABLE,Json(json!({"error":"세션 처리 상태를 확인하세요.","delivery":"unconfirmed"})))
    }
}
