use super::*;
pub(in crate::projects) fn identity(p:&V,t:&V)->Option<V>{
    let cwd=text(&p["cwd"]);
    let dir=text(&t["worktreePath"]);
    let key=task_id(text(&t["id"]));
    let base=files::absolute(cwd).ok()?;
    let folder=files::absolute(dir).ok()?;
    let root=base.join(".hub-worktrees").join(format!("task-{key}"));
    if !folder.starts_with(&root)||!files::directory(&folder).ok()?{return None}
    let origin=meta(cwd)?;
    let work=meta(dir)?;
    let name=format!("hub-task/{key}");
    if origin.repo!=work.repo||origin.prefix!=work.prefix||work.root!=root||
        work.reference!=format!("refs/heads/{name}")||!origin.reference.starts_with("refs/heads/")||
        origin.reference==work.reference{return None}
    let listed=crate::git_review::worktrees(cwd)?;
    if !listed.iter().any(|r|Path::new(text(&r["path"]))==root&&r["head"]==work.commit&&
        r["branch"]==name&&r["locked"]!=true&&r["prunable"]!=true){return None}
    let start=&t["startBase"];
    let first=text(&start["commit"]);
    if first.is_empty(){
        if origin.commit!=work.commit{return None}
    }else if text(&start["prefix"])!=origin.prefix||
        start.get("ref").is_some_and(|r|*r!=origin.reference)||
        first!=work.commit&&!includes(dir,first,&work.commit).ok()?||
        first!=origin.commit&&!includes(cwd,first,&origin.commit).ok()?{return None}
    let commit=if first.is_empty(){origin.commit.as_str()}else{first};
    Some(json!({"prefix":origin.prefix,"commit":commit,"ref":origin.reference,"workHead":work.commit}))
}
