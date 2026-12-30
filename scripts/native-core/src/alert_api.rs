use crate::alerts::{Reads,identify,schedule};
use napi::{Error,Result};
use napi_derive::napi;
use std::path::PathBuf;
use serde_json::Value as V;
fn parse(raw:&str)->Result<V>{
    serde_json::from_str(raw).map_err(|_|Error::from_reason("invalid alert data"))
}
fn invalid(_:std::io::Error)->Error{Error::from_reason("alert storage unavailable")}
#[napi]
pub struct AlertReads{file:Option<PathBuf>,reads:Option<Reads>}
#[napi]
impl AlertReads{
    #[napi(constructor)]
    pub fn new(dir:Option<String>)->Self{
        let file=dir.filter(|s|!s.is_empty()).map(|s|PathBuf::from(s).join("data/attention-seen.json"));
        let reads=match &file{None=>Some(Reads::default()),Some(f)=>Reads::load(f).ok()};
        Self{file,reads}
    }
    #[napi]
    pub fn acknowledge(&mut self,raw:String)->Result<String>{
        let data=parse(&raw)?;
        if self.reads.is_none(){
            if let Some(f)=&self.file{self.reads=Some(Reads::load(f).map_err(invalid)?)}
        }
        let result=self.reads.as_mut().unwrap().mark(self.file.as_deref(),&data).map_err(invalid)?;
        Ok(serde_json::to_string(&result).unwrap())
    }
    #[napi]
    pub fn unread(&self,ids:Vec<String>)->Vec<u32>{
        ids.into_iter().enumerate().filter(|(_,id)|self.reads.as_ref().is_none_or(|r|
            r.unread(&serde_json::json!({"ackId":id})))).take(60).map(|(i,_)|i as u32).collect()
    }
}
#[napi]
pub fn alert_id(raw:String)->Result<Option<String>>{
    Ok(identify(parse(&raw)?)["ackId"].as_str().map(String::from))
}
#[napi]
pub fn schedule_notices(raw:String)->Result<String>{
    Ok(V::Array(schedule::notices(&parse(&raw)?)).to_string())
}
#[napi]
pub fn project_notices(raw:String)->Result<String>{
    Ok(V::Array(crate::alerts::projects::notices(&parse(&raw)?)).to_string())
}
