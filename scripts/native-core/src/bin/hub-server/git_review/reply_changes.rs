//! Ephemeral, anonymous trees. Never accepts tree identifiers from an HTTP request.
use super::*;
use crate::schedule::storage::digest;
use write::backup::capture;
mod diff;
pub(crate) mod chat;
mod scope_view;
mod overlap;
pub(crate) use overlap::{Capture,begin};
#[cfg(test)] mod tests;

fn identity(path:&str)->String{
    #[cfg(windows)] let path=path.replace('\\',"/").to_lowercase();
    digest(path.as_bytes())
}
fn location(cwd:&str)->Option<(String,String)>{
    let cwd=directory(cwd).ok()?;
    if !Path::new(&cwd).ancestors().any(|p|p.join(".git").symlink_metadata().is_ok()){return None}
    let repo=root(&cwd).ok()?;
    Some((cwd,repo))
}

pub(crate) fn snapshot(cwd:&str)->Option<V>{
    let (dir,d)=location(cwd)?;
    take(&dir,&d)
}
fn take(dir:&str,d:&str)->Option<V>{
    let v=scope_view::read(dir,d)?;
    if v["unsafeIndex"]==true||v["review"]["canCommit"]!=true{return None}
    let tree=if ["unstaged","staged","untracked"].into_iter().all(|k|v[k].as_array().is_some_and(Vec::is_empty))
        &&oid(text(&v["commits"][0]["hash"])){
        let arg=format!("{}^{{tree}}",text(&v["commits"][0]["hash"]));
        git(d,&["rev-parse","--verify",&arg]).ok()?.trim().to_owned()
    }else{
        let tree=capture::anonymous(d,&v).ok()?;
        if scope_view::read(dir,d)?!=v{return None}
        tree
    };
    if !oid(&tree){return None}
    Some(json!({"repo":identity(&d),"scope":identity(&dir),"branch":digest(text(&v["branch"]).as_bytes()),
        "tree":tree,"at":crate::usage::millis()}))
}
pub(crate) fn compare(cwd:&str,before:&V,after:&V,token:&str)->Option<V>{
    let (dir,d)=location(cwd)?;
    if before["branch"]!=after["branch"]{return None}
    let resolve=|v:&V|{
        if v.is_string(){return capture::saved(&d,v).ok()}
        let sha=text(&v["tree"]);
        (v["scope"]==identity(&dir)&&v["repo"]==identity(&d)&&oid(sha)).then(||sha.to_owned())
    };
    let mut out=diff::read(&dir,&resolve(before)?,&resolve(after)?).ok()?;
    privacy::sanitize(&mut out,token).ok()?;
    Some(out)
}
