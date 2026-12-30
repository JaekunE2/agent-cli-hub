use super::*;
use std::{fs,io::Read,collections::BTreeMap,time::SystemTime};
use crate::archive::file;
mod reader;
type Stamp=(bool,u64,SystemTime,Option<SystemTime>);
pub(super) fn skip(name:&str)->bool{
    matches!(name.to_ascii_lowercase().as_str(),".git"|".hub-worktrees"|"node_modules"|".venv"|"__pycache__"|".cache"|".next")
}
pub(super) fn scan(root:&Path)->Result<BTreeMap<PathBuf,Stamp>>{
    inventory(root,false)
}
fn inventory(root:&Path,automatic:bool)->Result<BTreeMap<PathBuf,Stamp>>{
    let mut dirs=vec![PathBuf::new()];
    let mut out=BTreeMap::new();
    while let Some(relative)=dirs.pop(){
        let src=root.join(&relative);
        if !files::directory(&src).map_err(|_|io())?{return Err(io())}
        for entry in fs::read_dir(src).map_err(|_|io())?{
            let entry=entry.map_err(|_|io())?;
            let name=entry.file_name();
            if skip(&name.to_string_lossy())||automatic&&!crate::git_review::code_allowed(&name.to_string_lossy()){continue}
            let path=relative.join(name);
            let m=entry.path().symlink_metadata().map_err(|_|io())?;
            if !file::plain(&m)||!(m.is_file()||m.is_dir()){continue}
            if m.is_dir(){dirs.push(path.clone())}
            out.insert(path,(m.is_dir(),m.len(),m.modified().map_err(|_|io())?,m.created().ok()));
        }
    }
    Ok(out)
}
pub(super) fn tree(root:&Path,target:&Path)->Result<()>{
    copy(root,target,false)
}
pub(super) fn copy(root:&Path,target:&Path,automatic:bool)->Result<()>{
    let before=inventory(root,automatic)?;
    for (path,(dir,len,stamp,_)) in &before{
        let src=root.join(path);
        let dst=target.join(path);
        if *dir{fs::create_dir(dst).map_err(|_|io())?;continue}
        reader::copy(&src,&dst,*len,*stamp,automatic)?;
    }
    if inventory(root,automatic)?!=before{return Err(stale())}
    Ok(())
}
