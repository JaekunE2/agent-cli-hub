use super::*;
use axum::{routing::post,response::{IntoResponse,Response}};
use std::time::Instant;
mod manager;
mod profile;
mod platform;
mod native;
mod desktop;
pub(crate) mod acl;
#[cfg(test)]mod tests;

const DB:&str="data/local-sandbox-profiles.json";
const INVALID:Fail=(Code::BAD_REQUEST,"저장된 Sandbox 설정과 요청을 확인하세요.");
const BUSY:Fail=(Code::CONFLICT,"Windows Sandbox 작업 또는 실행 상태가 변경되었습니다. 새로고침하세요.");
const UNMANAGED:Fail=(Code::FORBIDDEN,"Hub에서 시작한 Sandbox 프로필만 제어할 수 있습니다.");
const UNAVAILABLE:Fail=(Code::CONFLICT,"Windows Sandbox CLI와 실행 상태를 확인하세요.");
trait Runtime{
    fn available(&self)->bool;
    fn list(&self)->Result<Vec<String>>;
    fn start(&self,id:&str,xml:&str)->Result<()>;
    fn stop(&self,id:&str)->Result<()>;
    fn connect(&self,id:&str)->Result<()>;
    fn probe(&self,id:&str)->Result<u64>;
}

pub fn routes()->Router<Hub>{
    let api=get(|headers:HeaderMap,Query(q):Query<Params>|run(headers,q,None))
        .post(|headers:HeaderMap,Query(q):Query<Params>,Json(b):Json<V>|run(headers,q,Some(b)));
    Router::new().route("/api/sandbox",api.clone()).route("/api/local-llm/sandbox",api)
        .route("/api/sandbox/desktop",post(desktop::handle))
}
fn local(headers:&HeaderMap)->Result<()>{
    if !headers.contains_key("host") || !crate::sessions::local(headers){
        return Err((Code::FORBIDDEN,"Sandbox는 Hub PC에서 직접 요청하세요."))
    }
    Ok(())
}
fn response(result:Result<Response>)->Response{
    let mut out=result.unwrap_or_else(|(c,e)|(c,Json(json!({"error":e}))).into_response());
    out.headers_mut().insert("cache-control",axum::http::HeaderValue::from_static("no-store"));
    out
}

async fn run(headers:HeaderMap,q:Params,b:Option<V>)->Response{
    response(spawn_blocking(move||{
        local(&headers)?;
        let chat=match q.get("id").filter(|s|!s.is_empty()){
            Some(id) if visible(id)=>disk::visible(id)?.1,
            Some(_)=>return Err(MISSING),
            None=>V::Null,
        };
        let mut out=manager::run(Path::new(DB),&native::Windows,&chat,b.as_ref(),profile::memory())?;
        if b.is_none(){
            platform::describe(&mut out,&chat);
            out["optIn"]=settings::omh_flags().to_json();
        }
        Ok(Json(out).into_response())
    }).await.unwrap_or(Err(IO)))
}
