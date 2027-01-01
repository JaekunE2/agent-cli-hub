use axum::{extract::State,http::{HeaderMap,StatusCode as Code},routing::get,Json};
use serde_json::{json,Value as V};
use std::{fs,path::{Path,PathBuf},sync::LazyLock};
use crate::{Hub,history,library::{self,files},redaction::clean,schedule::storage::digest};

mod store;
mod transfer;
mod notes;
mod links;
mod auto;
mod learning;
pub(crate) use learning::learn_preview;
mod wiki;
mod rebuild;
mod turns;
pub(crate) mod omh;
pub(crate) fn excerpt(s:&str,token:&str,n:usize)->String{cut(&turns::summary(s,token),n)}
pub(crate) fn finished(agent:&str,e:&V)->bool{turns::finished(agent,e)}
mod recall;
mod query;
mod decisions;
mod usage;
mod lookup;
mod project;
pub(crate) use project::references;
pub(crate) use recall::context;
use store::Store;
type Output=Result<V,String>;
type Reply=(Code,Json<V>);
const BAD:&str="프로젝트 기억 저장소와 접근 권한을 확인하세요.";
const INVALID:&str="작업 폴더를 확인하세요.";
const MISSING:&str="기록을 찾을 수 없습니다.";
static GATE:tokio::sync::Mutex<()>=tokio::sync::Mutex::const_new(());
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn cut(s:&str,n:usize)->String{
    let mut left=n;
    s.chars().take_while(|c|{let len=c.len_utf16();if len>left{return false}left-=len;true}).collect()
}
fn hash(s:&str)->String{digest(s.as_bytes())[..16].to_owned()}
fn uuid()->Result<String,String>{crate::schedule_write::new_uuid().map_err(|_|BAD.into())}
fn error(code:Code,msg:&str)->Reply{(code,Json(json!({"error":msg})))}

pub(crate) fn routes()->axum::Router<Hub>{
    axum::Router::new().route("/api/project-memory",get(handle).post(handle))
        .route("/api/transcript/sidechat",axum::routing::post(library::sidechat::ask))
}
async fn handle(State(h):State<Hub>,headers:HeaderMap,b:Option<Json<V>>)->Reply{
    if headers.get_all("x-hub-relay-role").iter().any(|v|v!="owner"){
        return error(Code::FORBIDDEN,"인증된 Hub에서만 사용할 수 있습니다.")
    }
    run(h,crate::sessions::local(&headers),b.map(|r|r.0)).await
}
pub(crate) async fn run(h:Hub,local:bool,request:Option<V>)->Reply{
    let mut b=request.unwrap_or_default();
    if !local&&!library::remote::project::bind(&h,&mut b).await{
        return error(Code::FORBIDDEN,"허브 PC에서 설정하세요.")
    }
    let action=text(&b["action"]);
    let result=if action=="search"&&local{lookup::run(b,h).await}
    else if action=="rebuild"{rebuild::start(h,b)}else{
        let lock=GATE.lock().await;
        let shared=if local&&matches!(action,"auto"|"wiki-learning"){
            Some(library::GATE.lock().await)
        }else{None};
        tokio::task::spawn_blocking(move||{
            let _locks=(lock,shared);
            let mut v=Store::load(&b)?.run(&b,local,&h.auth.token)?;
            if !local{library::remote::redact(&mut v,&h.auth.token);}
            Ok(v)
        }).await.unwrap_or_else(|_|Err(BAD.into()))
    };
    match result{Ok(v)=>(Code::OK,Json(v)),Err(msg)=>error(Code::BAD_REQUEST,&msg)}
}
