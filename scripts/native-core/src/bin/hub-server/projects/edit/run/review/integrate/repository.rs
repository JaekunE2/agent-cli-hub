use super::*;
use std::path::Path;
fn same(a:&str,b:&str)->bool{writer::key(Path::new(a))==writer::key(Path::new(b))}
pub(in crate::projects) fn commit(s:&str)->bool{
    matches!(s.len(),40|64)&&s.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase())
}
pub(in crate::projects) fn inspect(dir:&str)->Option<(String,String)>{
    let out=git(dir,&["rev-parse","--show-toplevel","--absolute-git-dir","HEAD","--symbolic-full-name","HEAD"])?;
    let mut lines=out.lines();
    if !same(lines.next()?,dir){return None}
    let base=Path::new(lines.next()?);
    let sha=lines.next()?;
    let branch=lines.next()?.strip_prefix("refs/heads/")?;
    if !base.is_absolute()||!commit(sha)||branch.is_empty()||lines.next().is_some(){return None}
    for k in ["MERGE_HEAD","REVERT_HEAD","CHERRY_PICK_HEAD","rebase-apply","rebase-merge","BISECT_START","index.lock","sequencer"]{
        if base.join(k).try_exists().ok()?{return None}
    }
    Some((sha.to_owned(),branch.to_owned()))
}
pub(in crate::projects) fn guard(dir:&str,sha:&str)->Option<String>{
    inspect(dir).filter(|v|v.0==sha).map(|v|v.1)
}
pub(in crate::projects) fn clean(cwd:&str)->bool{
    git(cwd,&["status","--porcelain","-z","--ignore-submodules=none","--untracked-files=normal"]).is_some_and(|s|s.is_empty())
}
pub(super) fn verified(p:&V,t:&V,sha:&str)->Option<String>{
    let dir=text(&t["worktreePath"]);
    let root=text(&p["cwd"]);
    if dir.is_empty()||same(dir,root)||!clean(dir){return None}
    let branch=guard(dir,sha)?;
    let common=|d|git(d,&["rev-parse","--path-format=absolute","--git-common-dir"]);
    if !same(common(dir)?.trim_end(),common(root)?.trim_end()){return None}
    crate::git_review::worktrees(root)?.into_iter().find(|v|v["locked"]==false&&v["prunable"]==false&&
        v["bare"]!=true&&v["detached"]!=true&&
        v["head"]==sha&&v["branch"]==branch&&same(text(&v["path"]),dir))?;
    Some(branch)
}
pub(in crate::projects::edit::run::review) fn approved(p:&V,t:&V,stamp:&V)->Option<V>{
    let s=text(&stamp["head"]);
    let target=text(&p["cwd"]);
    let tip=s.lines().nth(1)?;
    let source=verified(p,t,tip)?;
    let (head,branch)=inspect(target)?;
    let merge=git(target,&["merge-base",&head,tip])?;
    let base=merge.trim();
    if !commit(base){return None}
    if let Some(start)=t["startBase"]["commit"].as_str(){
        if !commit(start)||git(target,&["merge-base",start,base])?.trim()!=start{return None}
    }
    if t["startBase"]["ref"].as_str().is_some_and(|r|r.strip_prefix("refs/heads/")!=Some(branch.as_str())){return None}
    Some(json!({"commit":tip,"source":source,"base":base,"branch":branch}))
}
