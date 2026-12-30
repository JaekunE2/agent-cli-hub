use super::*;
use std::path::{Path,PathBuf};
use snapshot::repository::{data,includes,task_id};
const UNKNOWN:&str="소유 관계 확인 필요";
const BUSY:&str="사용 중";
const FREE:&str="정리 후보 · 병합 확인, 로컬 변경 없음";
mod check;
pub(in crate::projects) use check::identity;
fn active(p:&V,t:&V,terms:&[V],all:&[V],dir:&Path)->bool{
    let path=|s:&str|if cfg!(windows){PathBuf::from(s.to_lowercase())}else{PathBuf::from(s)};
    let folder=path(&dir.to_string_lossy());
    terms.iter().any(|v|v["exited"].is_null()&&(
        v["projectTask"]["projectId"]==p["id"]&&v["projectTask"]["taskId"]==t["id"]||
        path(text(&v["cwd"])).starts_with(&folder)))||
    all.iter().any(|row|rows(&row["tasks"]).iter().any(|a|
        path(text(&a["worktreePath"])).starts_with(&folder)&&(row["id"]!=p["id"]||t["id"]!=a["id"]||
            a["stage"]!="done"||a["nativeLaunch"].is_object()||
            a["lastRun"]["apiChatId"].is_string()&&a["lastRun"]["endedAt"].is_null())))
}
fn run(q:&Params,terms:&[V],recheck:Option<&str>)->Result<(V,String)>{
    let (_,board)=edit::transaction::open().map_err(|_|stale())?;
    let list=rows(&board["projects"]);
    let id=q.get("id").ok_or_else(bad)?;
    let task=q.get("task").ok_or_else(bad)?;
    let p=list.iter().find(|p|p["id"]==*id).ok_or_else(bad)?;
    let t=rows(&p["tasks"]).iter().find(|t|t["id"]==*task).filter(|t|!text(&t["worktreePath"]).is_empty())
        .ok_or_else(||fail(StatusCode::NOT_FOUND,"작업 폴더를 확인하세요."))?;
    let stamp=crate::schedule::storage::digest(json!([p["revision"],p["cwd"],t["worktreePath"]]).to_string().as_bytes());
    if recheck.is_some_and(|s|s!=stamp){return Err(stale())}
    let state=check::inspect(p,t,terms,list,recheck.is_some()).unwrap_or(UNKNOWN);
    Ok((json!({"state":state}),stamp))
}
pub(super) async fn status(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !crate::sessions::local(&headers){return deny()}
    let mut previous=None;
    for recheck in [false,true]{
        let Ok((terms,_))=h.host.display(&h.auth.token).await else{return stale()};
        let q=q.clone();
        let prior=previous.take();
        match tokio::task::spawn_blocking(move||run(&q,&terms,prior.as_deref())).await{
            Ok(Ok((row,key))) if !recheck&&row["state"]==FREE=>previous=Some(key),
            Ok(Ok((row,_)))=>return ok(row),
            Ok(Err(e))=>return e,
            _=>return stale()
        }
    }
    stale()
}
