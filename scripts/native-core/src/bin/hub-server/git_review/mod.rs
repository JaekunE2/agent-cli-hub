use std::{collections::HashMap,path::Path};
use axum::{Json,http::{HeaderMap,StatusCode},extract::{OriginalUri,Query,State}};
use serde_json::{Value as V,json};
use crate::{Hub,library::files};
mod command;
mod submitted;
pub(crate) use submitted::submitted;
pub(crate) mod reply_changes;
mod privacy;
mod publish;
mod scope;
pub(crate) fn project_alias(p:&V)->Option<String>{
    let (id,cwd)=(text(&p["id"]),text(&p["cwd"]));
    (!id.is_empty()&&!cwd.is_empty()&&p["archived"]!=true&&p["deleted"]!=true)
        .then(||scope::alias("project",id,cwd))
}
pub(crate) fn code_alias(t:&V)->Option<String>{
    target::eligible(t).then(||scope::Scope::session(t,true).display)
}
pub(crate) fn forge_target(q:&V,remote:bool,terms:&[V])->Option<String>{
    let s=scope::Scope::resolve(q,remote,terms).ok()?;
    directory(&s.cwd).ok()
}
pub(crate) fn forge_git(dir:&str,args:&[&str])->Option<String>{command::git(dir,args).ok()}
pub(crate) fn code_root(q:&V,terms:&[V])->Option<(String,String)>{
    let t=scope::Scope::resolve(q,true,terms).ok()?;
    Some((t.cwd,t.display))
}
pub(crate) fn searchable(dir:&Path)->Option<String>{
    let cwd=dir.to_str()?;
    if !dir.ancestors().any(|p|p.join(".git").symlink_metadata().is_ok()){return None}
    git(cwd,&["ls-files","-z","--cached","--others","--exclude-standard","--","."]).ok()
}
pub(crate) fn code_allowed(path:&str)->bool{stats::allowed(path)}
mod session;
mod write;
pub(crate) fn integration_lock()->Option<std::sync::RwLockWriteGuard<'static,()>>{write::lock().ok()}
mod target;
mod trees;
pub(crate) use trees::worktrees;
mod candidates;
mod changes;
pub(crate) mod monitor;
mod history;
mod stats;
mod read;
use command::*;
type Reply=(StatusCode,Json<V>);
type Failure=(StatusCode,&'static str);
type Result<T>=std::result::Result<T,Failure>;
const INVALID:Failure=(StatusCode::BAD_REQUEST,"저장소와 파일 경로를 확인하세요.");
const FAILED:Failure=(StatusCode::UNPROCESSABLE_ENTITY,"Git에서 정보를 읽지 못했습니다.");
const STALE:Failure=(StatusCode::CONFLICT,"세션이나 Git 대상이 바뀌었습니다. 새로고침하세요.");
const DENIED:Failure=(StatusCode::FORBIDDEN,"이 세션의 Git 저장소만 열 수 있습니다.");
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn number(v:&V)->Option<u64>{v.as_u64().or_else(||v.as_str()?.parse().ok())}
fn fail((code,msg):Failure)->Reply{(code,Json(json!({"ok":false,"error":msg})))}
pub async fn get(State(h):State<Hub>,OriginalUri(uri):OriginalUri,headers:HeaderMap,Query(q):Query<HashMap<String,String>>)->Reply{
    if !crate::sessions::local(&headers){return fail(DENIED)}
    serve(h,uri.path(),json!(q),false,false).await
}
pub async fn set(State(h):State<Hub>,OriginalUri(uri):OriginalUri,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return fail(DENIED)}
    serve(h,uri.path(),b,false,true).await
}
pub(crate) async fn serve(h:Hub,path:&str,q:V,remote:bool,write:bool)->Reply{
    let name=path.strip_prefix("/api/git/").or_else(||path.strip_prefix("/api/session/")).unwrap_or("");
    let terms=if remote||matches!(name,"edit-overlaps"|"impact")||q.get("ownerTerm").is_some()||name=="workspace"||name=="review"||name=="target"||write{
        match h.host.scoped_display(&h.auth.token,!remote&&matches!(name,"review"|"target")).await{Ok((t,_))=>t,Err(_)=>return fail(FAILED)}
    }else{vec![]};
    let op=name.to_string();
    static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(3);
    let Ok(slot)=LIMIT.acquire().await else{return fail(FAILED)};
    let hub=h.clone();
    let task=tokio::task::spawn_blocking(move||{
        let _slot=slot;
        let (mut data,guard)=if write&&op!="target"{(write::apply(&hub,&op,&q,remote,&terms)?,None)}else{read::run(&op,&q,remote,&terms,write)?};
        if remote{privacy::sanitize(&mut data,&hub.auth.token)?}
        Ok((data,guard))
    });
    match task.await{
        Ok(Ok((v,guard)))=>{
            if let Some(s)=guard{
                let Ok((all,_))=h.host.display(&h.auth.token).await else{return fail(FAILED)};
                if !all.iter().any(|t|target::eligible(t)&&target::key(t)==s.owner&&
                    target::current(t).0==s.rev&&scope::Scope::session(t,remote).cwd==s.cwd){return fail(STALE)}
            }
            (StatusCode::OK,Json(v))
        },
        Ok(Err(e))=>fail(e),Err(_)=>fail(FAILED)
    }
}
