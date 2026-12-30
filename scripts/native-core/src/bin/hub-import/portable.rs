use crate::{groups,plain,prefs,projects,Error};
use serde_json::{json,Value};
use std::{fs,io::Read,path::Path,time::{SystemTime,UNIX_EPOCH}};

const FILES:[&str;4]=["data/projects.json","session-groups.json","favorites.json","data/ui-prefs.json"];
const LIMIT:u64=64*1024*1024;
type Pending=Vec<(&'static str,Vec<u8>)>;

pub(super) fn collect(source:&Path,target:&Path)->Result<Pending,Error>{
    for f in ["config.json"].into_iter().chain(FILES){
        if plain(&target.join(f))?.is_some(){return Err(Error::Used)}
    }
    let now=SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_|Error::Invalid)?.as_millis() as u64;
    let mut pending=vec![("config.json",br#"{"resumeFavorites":false}"#.to_vec())];
    for f in FILES{
        let path=source.join(f);
        let Some(m)=plain(&path)? else{continue};
        if !m.is_file()||m.len()>LIMIT{return Err(Error::Invalid)}
        let mut data=Vec::new();
        fs::File::open(&path)?.take(LIMIT+1).read_to_end(&mut data)?;
        if data.len() as u64>LIMIT{return Err(Error::Invalid)}
        let v:Value=serde_json::from_slice(data.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&data))?;
        let name=f.strip_prefix("data/").unwrap_or(f);
        let obj=match name{
            "projects.json"=>projects::clean(&v,now)?,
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
    if pending.len()==1{return Err(Error::Empty)}
    Ok(pending)
}
