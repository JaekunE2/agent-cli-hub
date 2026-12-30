use super::*;
use crate::git_review::forge_git as git;
use integrate::repository as repo;

pub(super) fn pair(target:&Path,iso:&V)->bool{
    let src=text(&iso["sourceRoot"]);
    let work=text(&iso["workspace"]);
    let Some(cwd)=target.to_str()else{return false};
    let common=|dir|git(dir,&["rev-parse","--path-format=absolute","--git-common-dir"]);
    git(cwd,&["rev-parse","--show-toplevel"]).is_some_and(|d|Path::new(d.trim_end())==Path::new(src))&&
        common(src).is_some_and(|root|common(work).as_ref()==Some(&root))&&
        crate::git_review::worktrees(src).is_some_and(|rows|rows.iter().any(|v|
            Path::new(text(&v["path"]))==Path::new(work)&&v["locked"]==false&&v["prunable"]==false&&
            v["detached"]==true&&v["isMain"]==false))
}
pub(super) fn preview(t:&V,c:&V,dir:&Path)->Option<V>{
    let iso=&c["isolation"];
    let root=text(&iso["sourceRoot"]);
    let work=text(&iso["workspace"]);
    let base=text(&iso["base"]);
    if iso["kind"]=="copy"||Path::new(root)!=dir||!repo::commit(base)||!pair(dir,iso)||
        !repo::clean(work)||!repo::clean(root){return None}
    let (head,branch)=repo::inspect(root)?;
    let tip=crate::projects::git::head(work)?;
    if iso["sourceRef"]!=format!("refs/heads/{branch}")||
        git(root,&["merge-base",base,&tip])?.trim()!=base||
        git(root,&["merge-base",&head,&tip])?.trim()!=head{return None}
    let files=integrate::paths::list(root,&head,&tip,t)?;
    Some(json!({"head":head,"commit":tip,"branch":branch,"chatId":c["id"],"files":files}))
}
pub(super) fn apply(dir:&Path,v:&V)->Checked<()>{
    let root=dir.to_str().ok_or_else(conflict)?;
    let head=text(&v["head"]);
    let tip=text(&v["commit"]);
    if !repo::clean(root)||repo::guard(root,head).as_deref()!=v["branch"].as_str(){return Err(conflict())}
    if tip!=head{
        git(root,&["-c","merge.autostash=false","-c","submodule.recurse=false",
            "merge","--ff-only","--no-autostash","--no-overwrite-ignore","--no-edit","--no-stat",tip]).ok_or_else(conflict)?;
    }
    if repo::guard(root,tip).as_deref()!=v["branch"].as_str(){return Err(conflict())}
    Ok(())
}
