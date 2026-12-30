use super::*;
use crate::git_review::forge_git as git;
use crate::projects::plan::worktree_identity;
mod changes;
pub(super) mod watch;
#[cfg(test)] mod tests;

fn isolated(p:&V,t:&V)->Option<V>{
    let path=writer::folder(p,t)?;
    if !t["writePaths"].is_array()||writer::key(&path)!=writer::key(std::path::Path::new(text(&t["worktreePath"]))){return None}
    worktree_identity(p,t)
}
pub(super) fn review(p:&V,t:&V)->Option<()>{
    if text(&t["worktreePath"]).is_empty(){return Some(())}
    let base=isolated(p,t)?;
    let names=changes::all(t,&base)?;
    changes::alert(t,&base,&names).is_null().then_some(())
}
pub(super) fn start(p:&V,t:&V)->Output{
    if text(&t["worktreePath"]).is_empty(){return Ok(json!({"current":true}))}
    let fail=||conflict("격리된 작업 폴더의 소유 관계와 기준 브랜치를 확인하세요.");
    let mut base=isolated(p,t).ok_or_else(fail)?;
    let files=changes::dirty(text(&p["cwd"]),true).ok_or_else(fail)?;
    let mut count=0;
    for path in files{
        let name=path.strip_prefix(text(&base["prefix"])).ok_or_else(fail)?;
        if name.starts_with(".hub-worktrees/"){continue}
        if changes::covers(t,name,true){return Err(conflict("기존 로컬 변경과 작업 범위가 겹칩니다."))}
        count+=1;
    }
    let names=changes::all(t,&base).ok_or_else(fail)?;
    if !names.is_empty()&&(!t["startBase"]["commit"].is_string()||!changes::alert(t,&base,&names).is_null()){
        return Err(conflict("격리 폴더의 기존 변경과 작업 범위를 확인하세요."))
    }
    base.as_object_mut().unwrap().remove("workHead");
    base["localChanges"]=json!(count);
    Ok(base)
}
