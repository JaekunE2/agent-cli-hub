use super::*;
use std::collections::BTreeSet;
pub(super) fn load(dir:&Path)->Result<BTreeSet<String>>{
    let meta=dir.join(".hub-meta");
    if !files::directory(&meta).map_err(|_|failure())?{return Ok(BTreeSet::new())}
    let raw=files::read(&meta.join("pins.json"),64*1024).map_err(|_|failure())?;
    let Some(data)=raw else{return Ok(BTreeSet::new())};
    let set:BTreeSet<String>=serde_json::from_slice(&data).map_err(|_|failure())?;
    if set.len()>25{return Err(failure())}
    Ok(set)
}
pub(super) fn set(dir:&Path,n:&str,pin:bool)->Result<()>{
    let mut names=load(dir)?;
    if pin{
        if list::entry(&dir.join(n),false,false).is_none(){return Err(bad())}
        if !names.insert(n.to_owned()){return Ok(())}
        if names.len()>25{return Err(err(StatusCode::BAD_REQUEST,"고정할 자료는 최대 25개입니다."))}
    }else if !names.remove(n){return Ok(())}
    let meta=dir.join(".hub-meta");
    files::ensure(&meta).map_err(|_|failure())?;
    let path=meta.join("pins.json");
    files::atomic(&path,json!(names).to_string().as_bytes()).map_err(|_|failure())
}
