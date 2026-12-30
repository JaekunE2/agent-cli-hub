use super::*;
use crate::history::files::plain;
use std::{fs,path::Path,io::{Read,Seek,SeekFrom}};
mod actions;
pub(crate) use actions::router;
pub(super) fn registry()->Result<PathBuf>{
    let hub=env::current_dir().map_err(|_|IO)?;
    let harness=crate::research_location::directory(&hub).map_err(|_|IO)?;
    if let Some(dir)=env::var_os("RH_PROJECTS_ROOT").filter(|s|!s.is_empty()){
        return crate::research_location::join(&harness,Path::new(&dir)).ok_or(IO)
    }
    let config=crate::research_location::config(&harness).map_err(|_|IO)?;
    let dir=text(&config["projects_root"]);
    crate::research_location::join(&harness,Path::new(if dir.is_empty(){"../research"}else{dir})).ok_or(IO)
}
fn questions(file:&Path)->Option<usize>{
    let n=plain(file).filter(|m|m.is_file())?.len();
    let mut f=fs::File::open(file).ok()?;
    f.seek(SeekFrom::Start(n.saturating_sub(65536))).ok()?;
    let mut b=vec![];
    f.take(65536).read_to_end(&mut b).ok()?;
    Some(String::from_utf8_lossy(&b).lines().rev().take(400).filter(|s|s.starts_with("## ")).count())
}
pub(super) fn summary(dir:PathBuf)->Option<V>{
    if !plain(&dir)?.is_dir(){return None}
    let p=dir.join("research");
    if !plain(&p)?.is_dir(){return None}
    let s=sessions::disk::File::open(p.join("state.json")).ok()?.read().ok()??;
    if !s.is_object(){return None}
    let mut out=json!({"dir":dir,"slug":s["slug"].as_str().unwrap_or(dir.file_name()?.to_str()?),
        "name":s["project"],"workers":rows(&s["workers"]),"children":rows(&s["children"]),
        "questions":questions(&p.join("QUESTIONS.md")).unwrap_or(0),
        "goal":s["config"]["goal"].as_str().unwrap_or("P9_review"),"director":null,"review":null});
    for k in ["status","phase","iteration","next_action","wake_at","wait_reason","blocked_reason",
        "updated_at","gates","result","result_summary","lineage"]{out[k]=s[k].clone()}
    if plain(&p.join("PAUSE")).is_some_and(|m|m.is_file()){out["status"]="paused".into()}
    Some(out)
}
pub(super) fn get()->Result<V>{
    let root=registry()?;
    let mut items=vec![];
    if crate::library::files::directory(&root).map_err(|_|IO)?{
        for d in fs::read_dir(&root).map_err(|_|IO)?.flatten(){
            if let Some(v)=summary(d.path()){items.push(v)}
        }
    }
    items.sort_by(|a,b|text(&a["slug"]).cmp(text(&b["slug"])));
    Ok(json!({"projects":items,"root":root,"readOnly":true}))
}
