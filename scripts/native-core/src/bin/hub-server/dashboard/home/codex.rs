use super::{Hub,V,Reply,json,StatusCode,Json,text,rows};
use crate::library::files;
use std::{path::{Path,PathBuf},sync::Mutex,time::{Duration,Instant}};
mod reset;
pub(crate) mod tokens;
pub(crate) use tokens::request_cost;
type Result<T>=std::result::Result<T,&'static str>;
const BAD:&str="Codex 계정과 요청 값을 확인하세요.";
const IO:&str="Codex 사용량 자료를 확인할 수 없습니다.";
pub(super) async fn serve(h:Hub,path:&str,body:V,post:bool)->Reply{
    let usage=if path=="/api/codex/tokens"&&body.get("week").is_some(){
        tokio::time::timeout(Duration::from_millis(700),h.dashboard.usage.report(false)).await
            .map(|mut v|v["data"].take()).unwrap_or_default()
    }else{V::Null};
    let reset=path=="/api/codex/reset-credits";
    let r=tokio::task::spawn_blocking(move||if reset{reset::run(&body,post)}else{
        tokens::report(&body,&usage)
    }).await.unwrap_or(Err(IO));
    match r{
        Ok(v)=>(StatusCode::OK,Json(v)),
        Err(msg)=>(if msg==IO{StatusCode::SERVICE_UNAVAILABLE}else{StatusCode::BAD_REQUEST},
            Json(json!({"ok":false,"error":msg})))
    }
}
