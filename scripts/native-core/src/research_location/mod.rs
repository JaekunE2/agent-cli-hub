use serde_json::Value as V;
use std::{env,fs,io::Read,path::{Path,PathBuf}};
pub(crate) mod versions;
mod provider;
pub(crate) use provider::discover;
#[cfg(test)]mod tests;

// Resolve configuration as data. Never load the provider's JavaScript.
fn plain(path:&Path,dir:bool)->bool{
    let Ok(meta)=path.symlink_metadata()else{return false};
    #[cfg(windows)]{
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes()&0x400!=0{return false}
    }
    if dir{meta.is_dir()}else{meta.is_file()&&meta.len()<=1<<20}
}
fn json(path:&Path)->Option<V>{
    if !plain(path,false){return None}
    let mut raw=String::new();
    fs::File::open(path).ok()?.take(1_048_577).read_to_string(&mut raw).ok()?;
    if raw.len()>1<<20{return None}
    serde_json::from_str(raw.trim_start_matches('\u{feff}')).ok()
}
pub(crate) fn join(base:&Path,path:&Path)->Option<PathBuf>{
    #[cfg(windows)]{
        let p=path.to_str()?;
        if p.chars().any(char::is_control)||p.starts_with(['/', '\\'])||p.contains(':')&&!path.is_absolute(){return None}
    }
    let mut out=PathBuf::new();
    for part in base.join(path).components(){
        match part{
            std::path::Component::ParentDir=>if !out.pop(){return None},
            std::path::Component::CurDir=>{},
            std::path::Component::Normal(n) if n.to_string_lossy().contains(':')=>return None,
            other=>out.push(other)
        }
    }
    out.is_absolute().then_some(out)
}
fn select(hub:&Path,explicit:Option<PathBuf>)->Option<PathBuf>{
    if let Some(value)=explicit.filter(|p|!p.as_os_str().is_empty()){return join(hub,&value)}
    let cfg=json(&hub.join("config.json")).unwrap_or_default();
    if let Some(path)=cfg["researchHarness"].as_str().filter(|s|!s.is_empty()){
        return join(hub,Path::new(path))
    }
    provider::find(hub).or_else(||Some(hub.parent()?.join("research-harness")))
}
pub(crate) fn directory(hub:&Path)->std::io::Result<PathBuf>{
    let dir=select(hub,env::var_os("CCD_HARNESS").map(PathBuf::from))
        .ok_or(std::io::ErrorKind::InvalidInput)?;
    validate(&dir)?;
    Ok(dir)
}
pub(crate) fn config(dir:&Path)->std::io::Result<V>{
    validate(dir)?;
    let file=dir.join("config.json");
    match file.symlink_metadata(){
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Ok(V::Null),
        Err(e)=>Err(e),
        _=>json(&file).filter(V::is_object).ok_or(std::io::ErrorKind::InvalidData.into())
    }
}
fn validate(dir:&Path)->std::io::Result<()>{
    for ancestor in dir.ancestors().collect::<Vec<_>>().into_iter().rev(){
        match ancestor.symlink_metadata(){
            Err(e) if e.kind()==std::io::ErrorKind::NotFound=>break,
            Err(e)=>return Err(e),
            _ if !plain(ancestor,true)=>return Err(std::io::ErrorKind::InvalidInput.into()),
            _=>{}
        }
    }
    Ok(())
}
