use super::*;
use std::{fs,io};
use crate::schedule::storage;
fn code(e:io::Error)->napi::Error{
    napi::Error::from_reason(match e.kind(){
        io::ErrorKind::NotFound=>"ENOENT",io::ErrorKind::AlreadyExists=>"EEXIST",
        io::ErrorKind::PermissionDenied=>"EACCES",_=>"SCHEDULE_IO_ERROR"
    })
}
#[napi]
pub fn schedule_read(file:String)->napi::Result<Option<String>>{
    match fs::read_to_string(file){
        Ok(s)=>Ok(Some(s)),Err(e) if e.kind()==io::ErrorKind::NotFound=>Ok(None),
        Err(e)=>Err(code(e))
    }
}
#[napi]
pub fn schedule_version(raw:String)->napi::Result<String>{
    storage::schedule_version(&raw).map_err(napi::Error::from_reason)
}
#[napi]
pub fn schedule_publish(file:String,raw:String,exclusive:bool,mkdir:bool,expected:Option<String>)->napi::Result<String>{
    storage::schedule_publish(file,raw,exclusive,mkdir,expected).map_err(napi::Error::from_reason)
}
#[napi]
pub fn schedule_fields(raw:String,now:f64)->napi::Result<String>{
    let b:V=serde_json::from_str(&raw).map_err(|_|napi::Error::from_reason("Invalid schedule input"))?;
    Ok(match crate::schedule::fields::parse(&b["input"],&b["previous"],now as i64){
        Ok(result)=>json!({"result":result}),Err(error)=>json!({"error":error})
    }.to_string())
}
