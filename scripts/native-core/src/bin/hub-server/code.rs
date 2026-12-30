use axum::{Router,Json,extract::{DefaultBodyLimit,OriginalUri,State,Query},routing::{get,post},
    http::{HeaderMap,StatusCode as Code},response::{Response,IntoResponse}};
use std::{collections::HashMap,fs,path::{Path,PathBuf}};
use serde_json::{Value as V,json};
use crate::{Hub,library::files,history::files::plain,schedule::storage::digest};
mod path;
mod read;
mod history;
mod snapshot;
pub(crate) use snapshot::capture as snapshot_turn;
pub(crate) fn snapshot_path(p:&Path)->bool{
    let Ok(dir)=std::env::current_dir()else{return false};
    let p=p.to_string_lossy().replace('\\',"/").to_lowercase();
    let base=dir.to_string_lossy().replace('\\',"/").to_lowercase();
    ["data","uploads"].iter().all(|name|{
        let root=format!("{base}/{name}");
        p!=root&&!p.starts_with(&(root+"/"))
    })
}
mod write;
pub(crate) mod review;
mod operation;
mod search;
mod preview;
mod everything;
mod relay;
mod dispatch;
pub(crate) use dispatch::serve;
pub(crate) use relay::remote;
pub(crate) use dispatch::git_edit;

type Fail=(Code,Json<V>);
type Result<T>=std::result::Result<T,Fail>;
const MIB:usize=1024*1024;
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn fail(code:Code,msg:&str)->Fail{(code,Json(json!({"ok":false,"error":msg})))}
fn bad()->Fail{fail(Code::BAD_REQUEST,"파일 이름과 경로를 확인하세요.")}
fn denied()->Fail{fail(Code::FORBIDDEN,"작업 폴더 밖의 파일에는 접근할 수 없습니다.")}
fn io()->Fail{fail(Code::UNPROCESSABLE_ENTITY,"파일을 읽거나 변경할 수 없습니다.")}
fn missing()->Fail{fail(Code::NOT_FOUND,"파일이나 폴더를 찾을 수 없습니다.")}
fn uuid()->Result<String>{crate::schedule_write::new_uuid().map_err(|_|io())}
pub(crate) fn routes()->Router<Hub>{
    let mut r=Router::new().route("/api/code/file",get(view).post(save))
        .route("/api/code/operation",post(save))
        .route("/api/code/search-settings",get(view).post(save));
    for n in ["tree","find","search","history","preview"]{
        r=r.route(&format!("/api/code/{n}"),get(view));
    }
    r.layer(DefaultBodyLimit::max(4*MIB))
}
async fn view(State(h):State<Hub>,OriginalUri(uri):OriginalUri,headers:HeaderMap,Query(q):Query<HashMap<String,String>>)->Response{
    if !crate::sessions::local(&headers){return denied().into_response()}
    serve(h,uri.path(),json!(q),headers,false,false).await
}
async fn save(State(h):State<Hub>,OriginalUri(uri):OriginalUri,headers:HeaderMap,Json(q):Json<V>)->Response{
    if !crate::sessions::local(&headers){return denied().into_response()}
    serve(h,uri.path(),q,headers,false,true).await
}
struct Root{dir:PathBuf,label:String,remote:bool}
struct File{full:PathBuf,rel:String}

