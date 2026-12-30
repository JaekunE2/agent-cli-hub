use super::*;
use tokio::task::spawn_blocking;
use std::sync::LazyLock;
mod client;
mod private;
use private::clean;
mod gitlab;
mod events;
pub(crate) use events::{forge_scope,forge_events};
pub(crate) use gitlab::gitlab_session;
mod site;
mod target;
mod checks;
mod lookup;
mod action;
mod draft;
mod session;
mod project;
mod read;
mod watch;
pub(crate) use watch::start_forge;
#[cfg(test)] mod tests;
use client::BAD;
use site::Site;
use target::Target;
pub(crate) use read::remote as forge_read;
const CHANGED:&str="저장소 대상이나 요청이 바뀌었습니다. 새로고침 후 확인하세요.";
type Fetch<T>=std::result::Result<T,&'static str>;
fn error(msg:&str)->Reply{fail(StatusCode::CONFLICT,msg)}
fn oid(v:&V)->bool{
    let s=text(v);
    matches!(s.len(),40|64)&&s.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase())
}
fn number(v:&V)->Option<u64>{v.as_u64().filter(|n|(1..=9007199254740991).contains(n))}
static BUSY:LazyLock<Mutex<HashSet<String>>>=LazyLock::new(Default::default);
struct Lease(String);
impl Drop for Lease{fn drop(&mut self){if let Ok(mut set)=BUSY.lock(){set.remove(&self.0);}}}
fn claim(s:&Site)->Result<Lease>{
    let key=format!("{}#{}",s.base,s.branch);
    if !BUSY.lock().map_err(|_|stale())?.insert(key.clone()){return Err(error("같은 브랜치 요청을 처리 중입니다."))}
    Ok(Lease(key))
}
pub(super) fn routes()->Router<Hub>{
    Router::new().route("/api/projects/ci",get(read::local).post(watch::save))
        .route("/api/git/ci/watch",post(watch::save))
        .route("/api/git/ci",get(read::local))
        .route("/api/git/pr/draft",get(read::local))
        .route("/api/git/pr/create",post(write))
        .route("/api/projects/review",post(write))
        .layer(axum::extract::DefaultBodyLimit::max(128*1024))
}
async fn write(State(h):State<Hub>,OriginalUri(uri):OriginalUri,headers:HeaderMap,Query(q):Query<Params>,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return deny()}
    if !b.is_object(){return bad()}
    let pj=uri.path().starts_with("/api/projects/");
    let query=if pj{json!(q)}else{b.clone()};
    let target=match target::select(&h,pj,&query,false).await{Ok(v)=>v,Err(e)=>return e};
    let result=if pj{project::review(&h,&target,&query,&b).await}else{session::create(&h,&target,b).await};
    result.map(ok).unwrap_or_else(|e|e)
}
