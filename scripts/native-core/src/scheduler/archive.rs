use super::*;
use std::{fs,path::{Path,PathBuf}};
use crate::schedule::storage::digest;
mod file;
mod retention;
mod name;
mod existing;
mod policy;
mod resolve;
const LIFE:i64=30*86400000;
const MAX:u64=8*1048576;
mod capture;
use capture::capture;
pub fn action(b:&V)->Result<V>{
    let dir=Path::new(text(&b["dir"]));
    let now=number(&b["now"])?;
    Ok(match text(&b["op"]){
        "output"=>resolve::lookup(dir,&b["app"],&b["run"],&b["old"],now).unwrap_or(V::Null),
        "key"=>json!(name::key(b)),
        "prune"=>{retention::prune(dir,now,b["reserve"].as_u64(),text(&b["purge"])).ok_or("Invalid archive")?;V::Null},
        "capture"=>capture(dir,b,now).unwrap_or(json!("failed")),
        "lookup"=>name::lookup(dir,b,now).unwrap_or(json!({"status":"unavailable"})),
        _=>return Err("Invalid archive operation")
    })
}
#[napi]
pub fn schedule_verified(file:String,size:u32,hash:String)->Option<napi::bindgen_prelude::Buffer>{
    let bytes=file::read(Path::new(&file),&json!({"size":size}),false)?;
    (digest(&bytes)==hash).then(||bytes.into())
}
