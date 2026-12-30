use super::*;
use crate::git_review::forge_target;
#[derive(Clone,PartialEq)]
pub(super) struct Target{pub cwd:String,pub project:V,pub task:V}
pub(super) async fn select(h:&Hub,project:bool,q:&V,remote:bool)->Result<Target>{
    let q=q.clone();
    let terms=if !project&&(remote||!text(&q["ownerTerm"]).is_empty()){
        h.host.display(&h.auth.token).await.map_err(|_|stale())?.0
    }else{vec![]};
    spawn_blocking(move||{
        if !project{
            let cwd=forge_target(&q,remote,&terms).ok_or_else(stale)?;
            return Ok(Target{cwd,project:V::Null,task:V::Null})
        }
        if remote&&["cwd","path","url"].iter().any(|k|!text(&q[*k]).is_empty()){return Err(deny())}
        let p=crate::projects::existing(text(&q["id"])).ok_or_else(stale)?;
        let task=text(&q["task"]);
        let t=if task.is_empty(){&V::Null}else{
            rows(&p["tasks"]).iter().find(|t|t["id"]==task).ok_or_else(stale)?
        };
        let version=rows(&p["versions"]).iter().find(|v|v["number"]==t["version"]);
        let cwd=if !text(&t["worktreePath"]).is_empty(){text(&t["worktreePath"])}
            else if let Some(v)=version.filter(|v|v["snapshotId"].is_string()){text(&v["workspace"])}
            else{text(&p["cwd"])};
        let path=files::absolute(cwd).map_err(|_|bad())?;
        if !files::directory(&path).unwrap_or(false){return Err(bad())}
        let pick=crate::projects::view::pick;
        let project=pick(&p,"id currentVersion pausedAt archivedAt revision");
        let task=pick(t,"id version worktreePath stage termId lastSessionId");
        Ok(Target{cwd:cwd.into(),project,task})
    }).await.map_err(|_|stale())?
}
