use super::*;
use std::{fs,path::{Path,PathBuf},io::{BufRead,BufReader,Read,Seek,SeekFrom}};
mod data;
fn valid(id:&str)->bool{
    !id.is_empty()&&id.len()<=100&&id.bytes().all(|c|c.is_ascii_alphanumeric()||b"_-".contains(&c))
}
fn open(root:&Path,id:&str)->Option<fs::File>{
    if !valid(id)||!crate::library::files::directory(root).ok()?{return None}
    let f=crate::history::agy::live(&root.join(format!("agent-{id}.jsonl")))?;
    crate::archive::file::single(&f).then_some(f)
}
// Resolve only a unique first user prompt. Never scan subordinate logs in the list endpoint.
fn resolve(folder:&Path,items:&[V],row:&V,parent:&str)->Option<String>{
    if let Some(id)=row["_child"].as_str(){return valid(id).then(||id.to_owned())}
    let prompt=text(&row["prompt"]);
    if prompt.is_empty()||items.iter().filter(|t|t["prompt"]==prompt).count()!=1{return None}
    let mut found=None;
    let mut remaining=2_000_000;
    for (i,entry) in fs::read_dir(folder).ok()?.enumerate(){
        if i>=128||remaining==0{return None}
        let name=entry.ok()?.file_name();
        let Some(id)=name.to_str()?.strip_prefix("agent-").and_then(|n|n.strip_suffix(".jsonl"))else{continue};
        if !valid(id)||items.iter().any(|t|t["_child"]==id){continue}
        let f=open(folder,id)?;
        let mut buf=vec![];
        let n=f.take(remaining.min(256_000)).read_to_end(&mut buf).ok()?;
        remaining-=n as u64;
        if !data::matches(&buf,parent,id,prompt,row["startedAt"].as_i64().unwrap_or(0)){continue}
        if found.is_some(){return None}
        found=Some(id.to_owned())
    }
    found
}
pub(super) fn read(items:&[V],row:&V,parent:&str,remote:bool)->Option<Vec<V>>{
    let src=catalog::lookup(parent)?;
    if src.agent!="claude"{return None}
    let root:PathBuf=src.path.with_extension("").join("subagents");
    if !crate::library::files::directory(&root).ok()?{return None}
    let id=resolve(&root,items,row,parent)?;
    let f=open(&root,&id)?;
    data::tail(f,parent,&id,remote)
}
