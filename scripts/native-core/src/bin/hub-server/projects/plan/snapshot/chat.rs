use super::*;
use crate::git_review::{code_allowed,forge_git};

// Materialize only an explicitly requested side chat. Never add a branch or a linked
// worktree in the user's repository. Write outside the global session write lock.
pub(in crate::projects) fn stage(p:&V,source:&Path,id:&str)->Result<(tempfile::TempDir,String)>{
    let dir=source.to_str().ok_or_else(invalid)?;
    if source.parent().is_none()||std::env::current_dir().map_err(|_|io())?.starts_with(source)||
        !files::directory(source).map_err(|_|io())?{return Err(invalid())}
    let mut base=String::new();
    let stage=paths::prepare(&root()?,text(&p["id"]),id,"subchats",source,"start")?;
    if runs::git_managed(source)?{
        base=crate::projects::git::head(dir).ok_or_else(stale)?;
        let list=forge_git(dir,&["ls-tree","-r","-z",&base,"--","."]).ok_or_else(io)?;
        let mut selected=Vec::new();
        for record in list.split_terminator('\0'){
            let (_,name)=record.split_once('\t').ok_or_else(io)?;
            if !code_allowed(name){continue}
            selected.extend(record.as_bytes());
            selected.push(0);
        }
        git::extract(dir,&selected,stage.path())?;
        if crate::projects::git::head(dir).as_ref()!=Some(&base){return Err(stale())}
    }else{
        copy::copy(source,stage.path(),true)?;
    }
    Ok((stage,base))
}
pub(in crate::projects) fn managed(p:&V,path:&Path)->bool{
    let pid=text(&p["id"]);
    if pid.is_empty()||!pid.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'||b==b'_'){return false}
    let Some(parent)=root().ok().map(|dir|dir.join("subchats").join(pid))else{return false};
    let Some(rel)=path.strip_prefix(&parent).ok()else{return false};
    let parts=rel.iter().filter_map(|v|v.to_str()).collect::<Vec<_>>();
    matches!(parts.as_slice(),[id]|[id,"start"] if paths::key(id))&&files::directory(path).unwrap_or(false)
}
