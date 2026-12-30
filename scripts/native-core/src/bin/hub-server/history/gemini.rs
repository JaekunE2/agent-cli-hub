use super::{json,V,Params,Source,files,policy,catalog,parse::Info};
use std::{fs,path::Path,io::Read};
mod view;
pub(crate) mod api;
const LIMIT:u64=8*1024*1024;
const DIR:&str="data/gemini-chat";

pub fn valid(id:&str)->bool{
    id.strip_prefix("gemini-").is_some_and(|s|files::valid(s)&&!s.contains(|c:char|c.is_ascii_uppercase()))
}
pub fn discover(out:&mut Vec<Source>){
    let root=Path::new("data");
    if ![root,Path::new(DIR)].iter().all(|p|files::plain(p).is_some_and(|m|m.is_dir())){return}
    let Ok(entries)=fs::read_dir(DIR)else{return};
    for file in entries.flatten(){
        let path=file.path();
        let Some(id)=path.file_name().and_then(|s|s.to_str()).and_then(|s|s.strip_suffix(".json")).filter(|s|valid(s))else{continue};
        let Some(m)=files::plain(&path).filter(|m|m.is_file()&&m.len()<=LIMIT)else{continue};
        if let Ok(mtime)=m.modified(){
            out.push(Source{id:id.into(),path,root:root.into(),agent:"gemini",mtime})
        }
    }
}
fn load(src:&Source)->Option<V>{
    let mut body=String::new();
    src.file()?.take(LIMIT+1).read_to_string(&mut body).ok()?;
    if body.len() as u64>LIMIT{return None}
    let v:V=serde_json::from_str(body.trim_start_matches('\u{feff}')).ok()?;
    if v["id"]!=src.id.as_str()||v["contents"].as_array()?.len()>50000{return None}
    Some(v)
}
pub fn preview(src:&Source)->Option<Info>{Some(view::info(&load(src)?))}
pub fn read(q:&Params,remote:bool,api:bool)->Option<V>{
    let rules=policy::read()?;
    let archived=policy::archived()?;
    let visible=|id:&str|!rules.hidden.contains(id)&&!archived.contains(id);
    if let Some(id)=q.get("id"){
        if !valid(id)||!visible(id){return None}
        let src=catalog::lookup(id)?;
        let m=files::plain(&src.path)?;
        let chat=load(&src)?;
        super::changes::opened(&src,(m.len(),m.modified().ok()?,m.created().ok()));
        return view::detail(q,remote,api,&chat,&rules)
    }
    let mut chats=vec![];
    for s in catalog::list(false)?.files.iter().filter(|s|s.agent=="gemini"&&visible(&s.id)){
        let Some(i)=catalog::preview(s)else{continue};
        if i.gemini["cli"]==true{continue}
        chats.push(view::summary(i,remote,&rules));
        if chats.len()==2000{break}
    }
    Some(json!({"chats":chats,"readOnly":true,"accounts":[],"model":"gemini-3.5-flash-lite"}))
}
