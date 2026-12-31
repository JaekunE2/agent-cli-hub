use crate::{groups,plain,prefs,projects,Error};
use serde_json::{json,Value};
use std::{fs,io::Read,path::Path,time::{SystemTime,UNIX_EPOCH}};

const FILES:[&str;4]=["data/projects.json","session-groups.json","favorites.json","data/ui-prefs.json"];
const LIMIT:u64=64*1024*1024;
type Pending=Vec<(&'static str,Vec<u8>)>;

pub(super) fn read(path:&Path)->Result<Option<Value>,Error>{
    let Some(m)=plain(path)? else{return Ok(None)};
    if !m.is_file()||m.len()>LIMIT{return Err(Error::Invalid)}
    let mut data=Vec::new();
    fs::File::open(path)?.take(LIMIT+1).read_to_end(&mut data)?;
    if data.len() as u64>LIMIT{return Err(Error::Invalid)}
    let v:Value=serde_json::from_slice(data.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&data))?;
    Ok(Some(v))
}

pub(super) fn collect(source:&Path,target:&Path,local:bool)->Result<Pending,Error>{
    for f in ["config.json"].into_iter().chain(FILES){
        if plain(&target.join(f))?.is_some(){return Err(Error::Used)}
    }
    let now=SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_|Error::Invalid)?.as_millis() as u64;
    let mut config=json!({"resumeFavorites":false});
    if local{
        let v=read(&source.join("config.json"))?.unwrap_or(json!({}));
        if !v.is_object(){return Err(Error::Invalid)}
        if let Some(b)=v["mobileWeb"].as_bool(){config["mobileWeb"]=json!(b)}
        // Preserve an existing sibling vault on this PC only. Never trust a path supplied by an import.
        if v["vaultDir"].is_null()||v["vaultDir"]==""{
            if let (Some(old),Some(new))=(source.parent(),target.parent()){
                let vault=old.join("vault");
                if matches!(plain(&new.join("vault")),Ok(None))
                    &&plain(&vault).ok().flatten().is_some_and(|m|m.is_dir())
                    &&plain(&vault.join("manifest.json")).ok().flatten().is_some_and(|m|m.is_file())
                    &&plain(&vault.join("skills")).ok().flatten().is_some_and(|m|m.is_dir()){
                    config["vaultDir"]=json!(vault);
                }
            }
        }
    }
    let mut pending=vec![("config.json",serde_json::to_vec(&config)?)];
    for f in FILES.into_iter().chain(local.then_some("data/schedules.json")){
        let Some(v)=read(&source.join(f))? else{continue};
        let name=f.strip_prefix("data/").unwrap_or(f);
        let obj=match name{
            "projects.json"=>projects::clean(&v,now)?,
            "schedules.json"=>crate::local::schedules(v)?,
            "session-groups.json" if local=>crate::local::groups(source,&v)?,
            "session-groups.json"=>groups::clean(&v)?,
            "favorites.json"=>groups::favorites(&v)?,
            "ui-prefs.json" if v.is_object()=>prefs::merge(&json!({}),&v,now as i64),
            _=>return Err(Error::Invalid)
        };
        if obj["projects"]==json!([])||obj["groups"]==json!([])||obj==json!([])||obj==json!({}){continue}
        let body=serde_json::to_vec(&obj)?;
        if body.len()>LIMIT as usize||name=="ui-prefs.json"&&body.len()>1024*1024{return Err(Error::Invalid)}
        pending.push((name,body));
    }
    if pending.len()==1&&config.get("mobileWeb").is_none()&&config.get("vaultDir").is_none(){return Err(Error::Empty)}
    Ok(pending)
}
