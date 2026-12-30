use super::*;
use crate::library::files;
use std::{path::{Path,PathBuf},env};
#[derive(Default)]
pub(super) struct Config{
    pub model:String,pub effort:String,pub enabled:Vec<String>,pub cache:V
}
fn read(folder:&Path,file:&str,max:usize)->Option<Vec<u8>>{
    if !folder.is_absolute()||!files::directory(folder).ok()?{return None}
    files::read(&folder.join(file),max).ok()?
}
fn home()->Option<PathBuf>{
    env::var_os("USERPROFILE").or_else(||env::var_os("HOME")).map(PathBuf::from)
}
pub(super) fn codex()->Config{
    for_home(None)
}
pub(super) fn for_home(root:Option<PathBuf>)->Config{
    let mut c=Config::default();
    let Some(root)=root.or_else(||env::var_os("CODEX_HOME").map(PathBuf::from)).or_else(||home().map(|h|h.join(".codex")))else{return c};
    if let Some(bytes)=read(&root,"config.toml",1024*1024){
        for line in String::from_utf8_lossy(&bytes).lines(){
            let line=line.trim_start_matches('\u{feff}').trim();
            if line.starts_with('['){break}
            let Some((k,v))=line.split_once('=')else{continue};
            let v=v.split('#').next().unwrap_or("").trim();
            let value=v.trim_matches(['"', '\'']);
            match k.trim(){
                "model"=>c.model=value.into(),
                "model_reasoning_effort"=>c.effort=value.into(),
                "enabled-reasoning-efforts"=>c.enabled=serde_json::from_str(v).unwrap_or_default(),
                _=>{}
            }
        }
    }
    if let Some(bytes)=read(&root,"models_cache.json",8*1024*1024){
        c.cache=serde_json::from_slice(&bytes).unwrap_or_default();
    }
    c
}
pub(super) fn claude()->Config{
    let mut c=Config::default();
    let Some(dir)=home().map(|p|p.join(".claude"))else{return c};
    if let Some(data)=read(&dir,"settings.json",1024*1024).and_then(|v|serde_json::from_slice::<V>(&v).ok()){
        c.model=s(&data["model"]).trim().into();
        c.effort=s(&data["effortLevel"]).trim().into();
        if c.effort.is_empty(){c.effort=s(&data["effort"]).trim().into();}
    }
    c
}
pub(super) fn agy()->Config{
    let mut c=Config::default();
    let Some(dir)=home().map(|p|p.join(".gemini/antigravity-cli"))else{return c};
    if let Some(data)=read(&dir,"settings.json",1024*1024).and_then(|v|serde_json::from_slice::<V>(&v).ok()){
        c.model=s(&data["model"]).trim().into();
        c.effort=s(&data["effort"]).trim().into();
    }
    c
}
pub(super) fn agy_quota_models()->Vec<(String,String)>{
    let Some(report)=crate::history::policy::load("agy-quota.json") else{return vec![]};
    let mut out=vec![];
    for group in list(&report["groups"]).iter().take(64){
        let raw=s(&group["models"]);
        for item in raw.split(',').take(64){
            let id=item.trim();
            if id.is_empty()||!models::entry::model(id)||out.iter().any(|(k,_)|k==id){continue}
            out.push((id.to_owned(),id.to_owned()));
        }
    }
    out
}
