use std::{path::{Path,PathBuf},fs,env,time::SystemTime};
#[derive(Clone)]
pub struct Source{pub id:String,pub agent:&'static str,pub path:PathBuf,pub root:PathBuf,pub mtime:SystemTime}
pub fn valid(id:&str)->bool{
    id.len()==36&&id.bytes().enumerate().all(|(i,b)|if matches!(i,8|13|18|23){b==b'-'}else{b.is_ascii_hexdigit()})
}
pub fn plain(p:&Path)->Option<fs::Metadata>{
    let m=p.symlink_metadata().ok()?;
    #[cfg(windows)]{
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes()&0x400!=0{return None}
    }
    (!m.is_symlink()).then_some(m)
}
impl Source{
    pub fn file(&self)->Option<fs::File>{
        for p in self.path.ancestors().skip(1){
            if !plain(p)?.is_dir(){return None}
            if p==self.root{break}
        }
        if !plain(&self.path)?.is_file(){return None}
        fs::File::open(&self.path).ok()
    }
}
fn walk(root:&Path,dir:&Path,agent:&'static str,left:u8,out:&mut Vec<Source>){
    if !plain(dir).is_some_and(|m|m.is_dir()){return}
    let Ok(entries)=fs::read_dir(dir)else{return};
    for e in entries.flatten(){
        let path=e.path();
        let Some(name)=path.file_name().and_then(|s|s.to_str())else{continue};
        if left>0&&!name.ends_with(".jsonl"){
            if agent=="codex"&&!name.bytes().all(|b|b.is_ascii_digit()){continue}
            if name.rsplit_once("-work-slot").is_some_and(|(_,n)|n.parse::<u64>().is_ok()){continue}
            walk(root,&path,agent,left-1,out);
            continue
        }
        let Some(stem)=name.strip_suffix(".jsonl")else{continue};
        let id=if agent=="codex"{
            if !stem.starts_with("rollout-"){continue}
            stem.get(stem.len().saturating_sub(36)..).unwrap_or("")
        }else{stem};
        if valid(id){add(root,&path,id,agent,out)}
    }
}
fn add(root:&Path,path:&Path,id:&str,agent:&'static str,out:&mut Vec<Source>){
    let Some(m)=plain(path).filter(|m|m.is_file())else{return};
    if let Ok(mtime)=m.modified(){
        out.push(Source{id:id.into(),agent,path:path.into(),root:root.into(),mtime})
    }
}
#[path="roots.rs"] mod roots;
pub use roots::discover;
