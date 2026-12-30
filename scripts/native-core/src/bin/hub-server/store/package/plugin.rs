use super::*;
use crate::library::files;
use std::fs;
mod candidate;
mod sync;
pub(in crate::store) use sync::save_settings;
mod transaction;
#[cfg(test)] mod tests;

pub(super) fn owned(dir:&Path,app:&str)->bool{
    !app.is_empty()&&disk::read(&dir.join(".store-app"),256)
        .is_some_and(|s|std::str::from_utf8(&s).is_ok_and(|id|id.trim()==app))
}
pub(super) fn plugin(app:&V)->Result<Option<(PathBuf,String)>,Fail>{
    let rel=text(&app["hubPlugin"]);
    if rel.is_empty(){return Ok(None)}
    let sub=registry::relative(rel).filter(|p|!p.as_os_str().is_empty()).ok_or_else(invalid)?;
    let src=Path::new(text(&app["cwd"])).join(sub);
    let man=disk::read(&src.join("plugin.json"),128*1024).and_then(|s|disk::parse(&s)).ok_or_else(conflict)?;
    let id=text(&man["id"]);
    if !(1..=48).contains(&id.len())||!id.as_bytes()[0].is_ascii_alphanumeric()||
        !id.bytes().all(|c|c.is_ascii_lowercase()||c.is_ascii_digit()||b"-_".contains(&c))||
        matches!(id,"con"|"nul"|"prn"|"aux")||
        id.strip_prefix("com").or_else(||id.strip_prefix("lpt")).is_some_and(|n|n.len()==1&&n.as_bytes()[0].is_ascii_digit()){
        return Err(invalid())
    }
    Ok(Some((src,id.to_owned())))
}

pub(super) fn apply(pkg:&Package,old:&V,commit:impl FnOnce()->Result<(),Fail>)->Result<(),Fail>{
    if text(&old["hubPlugin"]).is_empty()&&text(&pkg.app["hubPlugin"]).is_empty(){return commit()}
    let owner=text(&pkg.app["id"]);
    if owner.is_empty()||!old.is_null()&&old["id"]!=owner{return Err(conflict())}
    let before=plugin(old)?;
    let after=plugin(&pkg.app)?;
    if after.as_ref().map_or("",|p|p.1.as_str())!=text(&pkg.review["hubPlugin"]){return Err(conflict())}
    let hub=std::env::current_dir().map_err(|_|unavailable())?;
    let local=hub.join("local");
    let root=local.join("plugins");
    files::ensure(&local).and_then(|_|files::ensure(&root)).map_err(|_|unavailable())?;
    let tmp=tempfile::Builder::new().prefix(".plugin-backup-").tempdir_in(&local).map_err(|_|unavailable())?;
    if let Some((src,_))=&after{candidate::prepare(&hub,&tmp.path().join("candidate"),src,pkg)?}
    let dest=|(_,id):(PathBuf,String)|root.join(id);
    transaction::swap(tmp,before.map(dest),after.map(dest),owner,commit)
}
