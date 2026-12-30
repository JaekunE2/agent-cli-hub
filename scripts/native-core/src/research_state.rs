use serde_json::Value;
use std::{fs,io::{self,Write},path::Path};

pub fn object(file:&Path)->io::Result<Value>{
    let text=fs::read_to_string(file)?;
    let data:Value=serde_json::from_str(text.trim_start_matches('\u{feff}'))?;
    if !data.is_object(){return Err(io::Error::other("expected JSON object"))}
    Ok(data)
}

// A stable lock file coordinates the dashboard and hook across atomic replacements.
pub fn replace(file:&Path,before:&Value,after:&Value)->io::Result<bool>{
    if !after.is_object(){return Err(io::Error::other("invalid research state"))}
    let dir=file.parent().ok_or_else(||io::Error::other("missing project directory"))?;
    let mut tmp=tempfile::Builder::new().prefix("state.json.").suffix(".tmp").tempfile_in(dir)?;
    tmp.write_all(&serde_json::to_vec_pretty(after)?)?;
    let lock=fs::OpenOptions::new().create(true).truncate(false).read(true).write(true)
        .open(dir.join("state.json.lock.tmp"))?;
    match lock.try_lock(){
        Ok(())=>{},
        Err(fs::TryLockError::WouldBlock)=>return Ok(false),
        Err(fs::TryLockError::Error(e))=>return Err(e)
    }
    if object(file)?!=*before{return Ok(false)}
    tmp.persist(file).map_err(|e|e.error)?;
    Ok(true)
}
