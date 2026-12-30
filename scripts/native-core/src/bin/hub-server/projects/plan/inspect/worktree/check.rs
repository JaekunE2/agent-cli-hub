use super::*;
mod pair;
pub(in crate::projects) use pair::identity;
struct Meta{repo:PathBuf,root:PathBuf,prefix:String,commit:String,reference:String}
fn meta(dir:&str)->Option<Meta>{
    let info=data(dir,&["rev-parse","--path-format=absolute","--git-common-dir","--show-prefix",
        "--show-toplevel","HEAD","--symbolic-full-name","HEAD"]).ok()?;
    let cols=info.lines().collect::<Vec<_>>();
    let [repo,prefix,root,commit,reference]=cols.as_slice()else{return None};
    Some(Meta{repo:PathBuf::from(repo),root:PathBuf::from(root),prefix:prefix.to_string(),
        commit:commit.to_string(),reference:reference.to_string()})
}
pub(super) fn inspect(p:&V,t:&V,terms:&[V],all:&[V],_recheck:bool)->Option<&'static str>{
    let (cwd,folder)=(text(&p["cwd"]),text(&t["worktreePath"]));
    let id=task_id(text(&t["id"]));
    let base=files::absolute(cwd).ok()?;
    let path=files::absolute(folder).ok()?;
    let dir=base.join(".hub-worktrees").join(format!("task-{id}"));
    if !path.starts_with(&dir)||!files::directory(&path).ok()?{return None}
    if active(p,t,terms,all,&dir){return Some(BUSY)}
    if _recheck{return Some(FREE)}
    let base=meta(cwd)?;
    let work=meta(folder)?;
    let branch=format!("hub-task/{id}");
    if base.repo!=work.repo||base.prefix!=work.prefix||dir!=work.root||
        work.reference!=format!("refs/heads/{branch}"){return None}
    let trees=crate::git_review::worktrees(cwd)?;
    if !trees.iter().any(|r|Path::new(text(&r["path"]))==dir&&r["head"]==work.commit&&
        r["branch"]==branch&&r["locked"]!=true&&r["prunable"]!=true){return None}
    if !data(folder,&["status","--porcelain=v1","-z","-uall","--ignore-submodules=none"]).ok()?.is_empty(){
        return Some("로컬 변경 있음")
    }
    if !includes(cwd,&work.commit,&base.commit).ok()?{return Some("미반영 커밋 확인 필요")}
    Some(FREE)
}
