use super::*;
use std::{fs,io::Read,collections::BTreeSet};
use regex::Regex;
mod inventory;
#[cfg(test)] mod tests;
mod parse;
mod health;
pub(super) use health::sensitive;
mod imports;
mod links;
mod summary;
const MAX:usize=450;
const FILE:u64=524288;
const LIMIT:u64=32*1024*1024;
type Item=(String,String,u64);
pub(super) fn build(target:&scope::Target,full:bool,token:&str,mut visit:impl FnMut(&V,&str))->Check<V>{
    let mut scope=json!({"maxFiles":MAX,"excludedFiles":0,"skippedDirs":0,"readErrors":0,"partialFiles":0});
    let mut issues=vec![];
    let input=inventory::list(&target.dir,&mut scope,&mut issues,token)?;
    let ids=input.iter().map(|(id,_,_)|id.as_str()).collect::<HashSet<_>>();
    let mut services=BTreeSet::new();
    let mut nodes=Vec::new();
    for (name,body,size) in &input{
        let mut node=parse::file(name,body,*size,&mut services,token);
        health::check(&mut issues,&mut node,body,token);
        node["imports"]=json!(imports::find(name,body,&ids));
        visit(&node,body);
        nodes.push(node);
    }
    let mut out=summary::finish(nodes,issues,services,full);
    if out["edgesClipped"]==true{scope["limitReached"]=true.into()}
    out["scope"]=scope;
    out["rootDir"]=json!(target.display);
    out["scannedAt"]=json!(crate::usage::millis());
    Ok(out)
}
pub(super) fn historical(dir:&str,commit:&str)->Check<tempfile::TempDir>{
    let tree=git(dir,&["ls-tree","-r","-l","-z",commit,"--","."]).ok_or_else(failed)?;
    let temp=tempfile::tempdir().map_err(|_|failed())?;
    let (mut total,mut count,mut data)=(0u64,0,Vec::new());
    for record in tree.split_terminator('\0'){
        let (header,path)=record.split_once('\t').ok_or_else(invalid)?;
        if !header.starts_with("100")||!(inventory::code(path)||path==".gitignore")||
            !crate::git_review::code_allowed(path)||path.split('/').any(inventory::skip){continue}
        let size=header.split_whitespace().nth(3).and_then(|v|v.parse::<u64>().ok()).ok_or_else(failed)?;
        if size>FILE{continue}
        if total+size>LIMIT||count>=MAX+1{break}
        total+=size;count+=1;
        data.extend(record.as_bytes());data.push(0);
    }
    plan::snapshot::git::extract(dir,&data,temp.path())?;
    Ok(temp)
}
