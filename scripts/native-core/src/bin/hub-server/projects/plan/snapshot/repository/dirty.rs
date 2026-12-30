use super::*;
pub(in crate::projects::plan) fn task_id(id:&str)->String{
    let key=id.chars().filter(|c|c.is_ascii_alphanumeric()||matches!(*c,'_'|'-')).take(8).collect::<String>();
    if key.is_empty(){"task".into()}else{key}
}
pub(in crate::projects::plan::snapshot) fn changed(p:&V,head:&str)->Result<bool>{
    let cwd=text(&p["cwd"]);
    let status=data(cwd,&["status","--porcelain=v1","-z","--ignore-submodules=none","--no-renames","-uall"])?;
    if status.is_empty(){return Ok(false)}
    let prefix=data(cwd,&["rev-parse","--show-prefix"])?;
    let start=format!("?? {}.hub-worktrees/task-",prefix.trim_end_matches(['\n','\r']));
    let done=rows(&p["tasks"]).iter().filter(|t|t["stage"]=="done").map(|t|task_id(text(&t["id"]))).collect::<HashSet<_>>();
    let mut candidates=vec![];
    for row in status.split_terminator('\0'){
        let Some(id)=row.strip_prefix(&start).and_then(|v|v.strip_suffix('/'))else{return Ok(true)};
        if !done.contains(id){return Ok(true)}
        candidates.push(id)
    }
    let list=data(cwd,&["worktree","list","--porcelain","-z"])?;
    for id in candidates{
        let branch=format!("refs/heads/hub-task/{id}");
        let path=Path::new(cwd).join(".hub-worktrees").join(format!("task-{id}"));
        let Some(dir)=path.to_str()else{return Ok(true)};
        if !files::directory(&path).is_ok_and(|v|v){return Ok(true)}
        let Some(commit)=list.split("\0\0").find_map(|row|{
            let mut parts=row.split('\0');
            let folder=parts.next()?.strip_prefix("worktree ")?;
            let rev=parts.next()?.strip_prefix("HEAD ")?;
            let name=parts.next()?.strip_prefix("branch ")?;
            (name==branch&&parts.next().is_none()&&Path::new(folder)==path).then_some(rev)
        })else{return Ok(true)};
        if !includes(cwd,commit,head)?{return Ok(true)}
        let meta=data(dir,&["status","--porcelain=v2","--branch","-z","--ignore-submodules=none","-unormal"])?;
        let details=meta.split_terminator('\0').collect::<Vec<_>>();
        if !details.contains(&format!("# branch.oid {commit}").as_str())||
            !details.contains(&format!("# branch.head hub-task/{id}").as_str())||
            details.iter().any(|s|!s.starts_with("# ")){return Ok(true)}
    }
    Ok(false)
}
