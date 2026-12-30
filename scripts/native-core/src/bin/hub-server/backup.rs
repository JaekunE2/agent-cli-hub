use crate::{Hub,sessions,snippets,library::files};
use axum::{extract::{State,DefaultBodyLimit},http::{StatusCode as Code,HeaderMap},routing::{get,post},
    response::{IntoResponse,Response},Router,Json};
use serde_json::{json,Value as V};
use std::path::{Path,PathBuf};
mod bundle;
mod groups;
mod books;
mod transaction;
mod prompts;
type Fail=(Code,&'static str);
type Result<T>=std::result::Result<T,Fail>;
const IO:Fail=(Code::CONFLICT,"설정 저장소나 파일 변경 여부를 확인하세요.");
const INVALID:Fail=(Code::BAD_REQUEST,"백업 파일 형식이나 항목을 확인하세요.");
const LARGE:Fail=(Code::PAYLOAD_TOO_LARGE,"설정 백업은 4MB까지 지원합니다.");
const MAX:usize=4*1024*1024;
const SCHEMA:&str="agent-cli-hub-backup-v1";
const GROUPS:&str="session-groups.json";
const PREFS:&str="data/ui-prefs.json";
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
pub(crate) fn routes()->Router<Hub>{
    Router::new()
        .route("/api/system/backup/export",get(export))
        .route("/api/system/backup/import",post(import).layer(DefaultBodyLimit::max(MAX+1024)))
}
async fn export(State(h):State<Hub>,headers:HeaderMap)->Response{run(h,headers,None).await}
async fn import(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Response{run(h,headers,Some(b)).await}
async fn run(h:Hub,headers:HeaderMap,b:Option<V>)->Response{
    let download=b.is_none();
    let result=if !sessions::local(&headers){
        Err((Code::FORBIDDEN,"백업과 복원은 로컬 허브에서만 가능합니다."))
    }else{
        tokio::task::spawn_blocking(move||{
            let _groups=sessions::WRITE.write().map_err(|_|IO)?;
            let _ui=crate::settings::IO.lock().map_err(|_|IO)?;
            let _snippets=snippets::WRITE.lock().map_err(|_|IO)?;
            bundle::handle(&h,b)
        }).await.unwrap_or(Err(IO))
    };
    let body=match result{
        Ok(v) if download=>{
            let date=chrono::Utc::now().format("%Y%m%d").to_string();
            ([("content-disposition",format!("attachment; filename=\"agent-cli-hub-backup-{date}.json\""))],Json(v)).into_response()
        }
        Ok(v)=>Json(v).into_response(),
        Err((code,msg))=>(code,Json(json!({"ok":false,"error":msg}))).into_response()
    };
    ([("cache-control","no-store"),("x-content-type-options","nosniff")],body).into_response()
}
