use super::*;
use axum::{extract::{OriginalUri, Query,State},http::HeaderMap,routing::post};
use crate::library::files;
use std::{path::{Path,PathBuf},fs,collections::HashMap};
use disk::*;
pub(super) use disk::valid as valid_name;
mod disk;
mod documents;
mod mcp;
pub(crate) use mcp::probe::Reader as McpReader;
mod state;
mod inspect;
mod check;
mod dispatch;
pub(crate) use dispatch::{install_learned,learned_active,learning_vault};
mod startup;
pub(crate) use startup::project_vault;
#[cfg(test)] mod tests;
type R<T>=Result<T,Fail>;
const BAD:Fail=(Code::BAD_REQUEST,"공통 자원 이름과 입력 내용을 확인하세요.");
const STALE:Fail=(Code::CONFLICT,"편집 중 원본이 바뀌었거나 동일한 이름이 있습니다. 다시 확인하세요.");
const MISS:Fail=(Code::NOT_FOUND,"공통 자원을 찾을 수 없습니다.");
const IO:Fail=(Code::SERVICE_UNAVAILABLE,"공통 자원 경로 또는 파일을 확인하세요.");
const CLIS:[&str;3]=["claude","codex","agy"];
const PENDING:Fail=(Code::NOT_IMPLEMENTED,"이 작업은 현재 로컬 허브에서 지원하지 않습니다. 원본을 유지했습니다.");

pub fn routes()->Router<crate::Hub>{
    let mut r=Router::new().route("/api/vault",get(read));
    for key in ["cli","skill","skill/batch","skill-check/env","gather"]{
        r=r.route(&format!("/api/vault/{key}"),get(read));
    }
    for key in ["dir","open-dir","autoload","sync","sync/preview","skill","harness","mcp","skill/check","skill/review","skill/batch","skill-check/config","mcp/check","mcp/preview","gather","import"]{
        r=r.route(&format!("/api/vault/{key}"),post(write));
    }
    r
}
async fn read(State(h):State<crate::Hub>,head:HeaderMap,OriginalUri(uri):OriginalUri,
              Query(q):Query<HashMap<String,String>>)->Reply{
    call(h,head,uri.path(),false,json!(q)).await
}
async fn write(State(h):State<crate::Hub>,head:HeaderMap,OriginalUri(uri):OriginalUri,bytes:axum::body::Bytes)->Reply{
    let b=if bytes.is_empty(){json!({})}else{serde_json::from_slice(&bytes).unwrap_or_default()};
    call(h,head,uri.path(),true,b).await
}
async fn call(h:crate::Hub,head:HeaderMap,path:&str,post:bool,b:V)->Reply{
    if !head.contains_key("host")||!crate::sessions::local(&head){
        return (Code::FORBIDDEN,Json(json!({"error":"로컬 허브에서만 변경하거나 열 수 있습니다."})))
    }
    let key=path.trim_start_matches("/api/vault").trim_start_matches('/').to_owned();
    if matches!(key.as_str(),"mcp/check"|"mcp/preview"){
        if (key=="mcp/preview")!=(b["preview"]==true){return (BAD.0,Json(json!({"ok":false,"error":BAD.1})))}
        return match mcp::probe::run(&b,h.port).await{
            Ok(v)=>(Code::OK,Json(v)),Err((c,e))=>(c,Json(json!({"ok":false,"error":e})))
        }
    }
    let status=if post&&key=="skill/batch"{Code::ACCEPTED}else{Code::OK};
    match tokio::task::spawn_blocking(move||{
        if !b.is_object(){return Err(BAD)}
        if key=="skill/review"&&post{return check::review(&b,h.port,&h.auth.token)}
        if key=="skill-check/env"&&!post{return check::env_info()}
        if key=="skill-check/config"&&post{
            let _write=WRITE.lock().map_err(|_|IO)?;
            return check::set_config(&b)
        }
        if matches!(key.as_str(),"skill/check"|"skill/batch"){
            return check::run(key=="skill/batch",post,&b)
        }
        let _write=WRITE.lock().map_err(|_|IO)?;
        dispatch::run(&key,post,&b,&h.auth.token)
    }).await.unwrap_or(Err(IO)){
        Ok(v)=>(status,Json(v)),Err((c,e))=>(c,Json(json!({"ok":false,"error":e})))
    }
}
