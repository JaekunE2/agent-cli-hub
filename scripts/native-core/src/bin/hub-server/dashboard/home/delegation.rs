use super::*;
use std::sync::Mutex;
mod config;
mod approval;
pub(crate) use approval::{authorize,meeting,cooperate,workflow};
mod pipeline;
mod records;
mod targets;
mod binding;
mod review;
use tokio::sync::watch;
pub(crate) use pipeline::post;
fn now()->u64{crate::usage::millis() as u64}
const FILE:&str="data/ai-delegation.json";
pub(crate) fn review_config()->Result<V>{
    get("/api/delegation/config",None,false).map(|mut v|v["config"].take())
}
pub(super) fn get(path:&str,body:Option<V>,relay:bool)->Result<V>{
    static LOCK:Mutex<()>=Mutex::new(());
    let _guard=LOCK.lock().map_err(|_|IO)?;
    let f=sessions::disk::File::open(FILE).map_err(|_|IO)?;
    let prior=f.read().map_err(|_|IO)?.unwrap_or_else(||json!({}));
    if !prior.is_object(){return Err(IO)}
    let mut raw=prior.clone();
    if let Some(patch)=body{
        let map=patch.as_object().ok_or(BAD)?;
        for (k,v) in map{
            match k.as_str(){
                "defaults"|"accounts"|"models"|"efforts"=>{
                    if relay&&k=="accounts"{continue}
                    if !raw[k].is_object(){raw[k]=json!({})}
                    raw[k].as_object_mut().ok_or(IO)?.extend(v.as_object().ok_or(BAD)?.clone());
                }
                "mode"|"allowedAgents"|"relay"|"maxCallsPerSession"|"maxCallsPerDay"=>raw[k]=v.clone(),
                "redactSecrets"|"afterApi" if !relay=>raw[k]=v.clone(),
                _=>return Err(BAD)
            }
        }
        let normalized=config::clean(&raw);
        for k in map.keys(){if let Some(v)=normalized.get(k){raw[k]=v.clone()}else{return Err(BAD)}}
        if raw!=prior{f.save(&raw).map_err(|e|e.0)?;policy::invalidate(FILE)}
    }
    let mut clean=config::clean(&raw);
    if relay{clean["accounts"]=json!({});clean["afterApi"]=json!([])}
    let mut data=json!({"ok":true,"config":clean});
    if path.ends_with("/state"){
        if !relay{approval::stats(&mut data)?}
        data["approvals"]=if relay{json!([])}else{approval::list()?};
        data["pipelines"]=if relay{json!([])}else{records::list()?};
        data["executionAvailable"]=json!(!relay)
    }
    Ok(data)
}
