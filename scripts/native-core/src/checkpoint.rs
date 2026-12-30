use napi::{Error,Result};
use napi_derive::napi;
use std::path::Path;
mod io;

#[napi]
pub fn read_checkpoint(file:String)->Result<Option<String>>{
    io::read_checkpoint(Path::new(&file)).map_err(Error::from_reason)
}

#[napi]
pub fn save_checkpoint(file:String,raw:String)->Result<()>{
    io::save_checkpoint(Path::new(&file),&raw,None).map_err(Error::from_reason)
}
