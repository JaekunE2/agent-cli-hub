use super::*;
use crate::{library::files,schedule::storage::digest};
use std::path::{Path,PathBuf};
#[cfg(test)]mod tests;
#[derive(PartialEq,Eq)]
pub(super) struct Modules{pub path:PathBuf,pub key:String}
fn package(dir:&Path,source:&Path)->Option<Modules>{
    let path=source.join("node_modules");
    if !files::directory(dir).ok()?||!files::directory(&path).ok()?||
        dir.join("node_modules").try_exists().ok()?||std::env::split_paths(&path).count()!=1{return None}
    let mut versions=Vec::new();
    for name in ["package.json","package-lock.json","npm-shrinkwrap.json","pnpm-lock.yaml","yarn.lock"]{
        let read=|root:&Path|files::read(&root.join(name),5000000).ok();
        let a=read(source)?;
        let b=read(dir)?;
        if a!=b||name=="package.json"&&a.is_none(){return None}
        if let Some(bytes)=a{versions.push((name,digest(&bytes)))}
    }
    Some(Modules{path,key:digest(json!(versions).to_string().as_bytes())})
}
// Never install packages or inherit a user's NODE_PATH. Use only the closest matching package.
fn detect(root:&Path,source:&Path,test:&str)->Option<Modules>{
    if root==source{return None}
    let file=root.join(test);
    for dir in file.parent()?.ancestors(){
        let prefix=dir.strip_prefix(root).ok()?;
        if dir.join("package.json").try_exists().ok()?{return package(dir,&source.join(prefix))}
    }
    None
}
pub(super) fn approved(p:&V,t:&V,root:&Path,test:&str)->Option<Modules>{
    let source=files::absolute(text(&p["cwd"])).ok()?;
    if root==source||files::absolute(text(&t["worktreePath"])).ok()?!=root{return None}
    target::trust(&source)?;
    crate::projects::plan::worktree_identity(p,t)?;
    detect(root,&source,test)
}
pub(super) fn lookup(b:&V,root:&Path,test:&str)->Option<Modules>{
    let p=crate::projects::existing(text(&b["project"]))?;
    let t=rows(&p["tasks"]).iter().find(|t|t["id"]==b["task"])?;
    approved(&p,t,root,test)
}
