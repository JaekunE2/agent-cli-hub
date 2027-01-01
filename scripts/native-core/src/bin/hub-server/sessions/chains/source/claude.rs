use super::*;
use crate::{history::files,library::files as local,workspace::folder};
use std::{env,fs};

// Claude reserves a session ID before creating its transcript. During a catalog
// miss, probe that one filename in project roots without walking their contents.
pub(super) fn pending(id:&str)->Option<files::Source>{
    if !files::valid(id){return None}
    let home=env::var("USERPROFILE").or_else(|_|env::var("HOME")).ok()?;
    let root=local::absolute(&home).ok()?.join(".claude");
    let projects=root.join("projects");
    if !local::directory(&projects).ok()?{return None}
    let name=format!("{id}.jsonl");
    let mut hit=None;
    for entry in fs::read_dir(projects).ok()?{
        let entry=entry.ok()?;
        if !entry.file_type().ok()?.is_dir()||entry.file_name().to_string_lossy()
            .rsplit_once("-work-slot").is_some_and(|(_,n)|n.parse::<u64>().is_ok()){continue}
        let dir=entry.path();
        if !files::plain(&dir).is_some_and(|m|m.is_dir()){continue}
        let path=dir.join(&name);
        let Some(meta)=files::plain(&path).filter(|m|m.is_file())else{continue};
        if hit.is_some(){return None}
        hit=Some(files::Source{id:id.into(),agent:"claude",path,root:root.clone(),mtime:meta.modified().ok()?});
    }
    hit
}
pub(super) fn verify(t:&V,e:&V)->Option<()>{
    if e["sessionId"]!=t["sessionId"]{return None}
    let a=folder::inspect(e["cwd"].as_str()?)?;
    let b=folder::inspect(t["cwd"].as_str()?)?;
    (a["key"]==b["key"]&&a["identity"]==b["identity"]).then_some(())
}
