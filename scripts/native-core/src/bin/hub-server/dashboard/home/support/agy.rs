use super::*;
use crate::library::files;
use std::{path::Path,sync::{Mutex,Condvar},time::{Duration,Instant}};
mod quota;
mod probe;
pub(super) mod swap;
mod parse;
mod benefits;
pub(crate) use benefits::router as benefits_router;
const CACHE:&str="agy-quota.json";
const CONFIG:&str="data/google-benefits.json";

pub(super) fn run(path:&str,b:Option<V>,relay:bool)->Result<V>{
    let args=b.unwrap_or_default();
    match path{
        "/api/agy/benefits/config" if relay=>Err(StatusCode::FORBIDDEN),
        "/api/agy/benefits/config"=>benefits::save(&args),
        "/api/agy/benefits"=>benefits::get(&args,relay),
        "/api/agy/usage" if relay=>Err(StatusCode::FORBIDDEN),
        _=>quota::show(path.ends_with("/usage")||args.get("force").is_some(),relay)
    }
}
fn email(raw:&str)->Option<String>{
    let key=raw.trim().to_ascii_lowercase();
    let (user,domain)=key.split_once('@')?;
    if user.is_empty()||domain.is_empty()||key.len()>254||domain.contains('@')||
        !key.bytes().all(|c|c.is_ascii_alphanumeric()||b"._@+-".contains(&c)){return None}
    Some(key)
}
fn write(name:&'static str,data:&V,old:Option<&[u8]>)->Result<()>{
    let path=env::current_dir().map_err(|_|IO)?.join(name);
    let bytes=serde_json::to_vec_pretty(data).map_err(|_|IO)?;
    if bytes.len()>2*1024*1024{return Err(BAD)}
    match old{
        Some(before)=>files::edit(&path,&bytes,before),
        None=>files::create(&path,&bytes)
    }.map_err(|_|CONFLICT)?;
    policy::invalidate(name);
    Ok(())
}
