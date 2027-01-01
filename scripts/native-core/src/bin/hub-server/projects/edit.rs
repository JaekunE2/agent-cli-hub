use super::*;
use crate::{Hub,sessions};
use axum::extract::{State,OriginalUri};
pub(super) mod transaction;
pub(crate) mod register;
mod remote;
pub(crate) mod run;
mod cycle;
mod draft;
mod cards;
mod handoff;
mod constraints;
mod versions;
mod folder;
type Failure=(StatusCode,&'static str);
type Result<T>=std::result::Result<T,Failure>;
const INVALID:Failure=(StatusCode::BAD_REQUEST,"프로젝트 이름, 작업, 경로와 실행 설정을 확인하세요.");
const IO:Failure=(StatusCode::SERVICE_UNAVAILABLE,"프로젝트 파일을 읽거나 저장할 수 없습니다.");
const STALE:Failure=(StatusCode::CONFLICT,"다른 화면에서 변경했습니다. 새로고침 후 다시 저장하세요.");
const UNKNOWN:Failure=(StatusCode::NOT_FOUND,"프로젝트를 찾을 수 없습니다.");
const FROZEN:Failure=(StatusCode::CONFLICT,"진행 중인 작업의 실행 설정과 담당 경로를 확인하세요.");
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn now()->u64{crate::usage::millis() as u64}
fn deny((code,error):Failure)->Reply{(code,Json(json!({"ok":false,"error":error})))}
pub(crate) async fn write(State(h):State<Hub>,OriginalUri(uri):OriginalUri,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return deny((StatusCode::FORBIDDEN,"로컬 허브에서만 변경할 수 있습니다."))}
    save(h,uri.path().to_owned(),b,false).await
}
pub(super) async fn save(h:Hub,path:String,b:V,relay:bool)->Reply{
    if !b.is_object()||b["summaryOnly"]==true{return deny(INVALID)}
    if path=="/api/projects"&&(b.get("snapshotVersion").is_some()||b.get("restoreVersion").is_some()||b.get("finalizeVersion").is_some()){
        if relay{return deny((StatusCode::FORBIDDEN,"버전 파일은 허브 PC에서만 관리할 수 있습니다."))}
        return super::plan::snapshot::save(h,b).await
    }
    if b["autopilot"]==true&&!h.host.project{
        return deny((StatusCode::CONFLICT,"자동 실행에는 터미널 호스트 업데이트가 필요합니다."))
    }
    let terms=if relay||rows(&b["termIds"]).is_empty(){vec![]}else{
        let Ok((terms,_))=h.host.display(&h.auth.token).await else{return deny(IO)};
        terms
    };
    let hub=h.clone();
    match tokio::task::spawn_blocking(move||{
        let (value,id,changed)=transaction::apply(&path,&b,&terms,relay)?;
        if changed{
            crate::events::publish(&h.bus,"projects",&json!({"projectId":id}));
            crate::events::publish(&h.bus,"overview",&json!({}));
            if h.host.project&&(path=="/api/projects"||
                path=="/api/projects/lifecycle"&&b["action"]=="resume"){
                run::auto::trigger(hub,&value["project"]);
            }
        }
        Ok(value)
    }).await{
        Ok(Ok(value))=>(StatusCode::OK,Json(value)),
        Ok(Err(e))=>deny(e),
        Err(_)=>deny(IO),
    }
}
