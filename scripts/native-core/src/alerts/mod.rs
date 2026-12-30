use serde_json::{json,Value as V};
use sha2::{Digest,Sha256};
use std::{collections::HashSet,path::Path,io,fs,io::Write};
pub mod schedule;
pub mod projects;
fn rows(v:&V)->&[V]{v.as_array().map(Vec::as_slice).unwrap_or_default()}
fn yes(v:&V)->bool{!v.is_null()&&v!=false&&v!=""&&v!=0}
pub fn identify(mut a:V)->V{
    if !a.is_object()||matches!(a["kind"].as_str(),Some("term"|"structured")){return a}
    let ver=if yes(&a["event"]){&V::Null}else{&a["version"]};
    let identity=json!([a["kind"],a["id"],a["task"],a["event"],a["at"],ver]);
    let digest=Sha256::digest(identity.to_string().as_bytes());
    a["ackId"]=V::String(digest.iter().map(|b|format!("{b:02x}")).collect());
    a
}
fn valid(v:&V)->bool{
    v.as_str().is_some_and(|s|s.len()==64&&s.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase()))
}
#[derive(Default)]
pub struct Reads(Vec<String>,HashSet<String>);
impl Reads{
    fn new(ids:Vec<String>)->Self{
        let mut seen=HashSet::new();
        let ids=ids.into_iter().filter(|s|seen.insert(s.clone())).collect();
        Self(ids,seen)
    }
    pub fn load(file:&Path)->io::Result<Self>{
        if !file.try_exists()?{return Ok(Self::default())}
        let raw:Vec<V>=serde_json::from_slice(&fs::read(file)?)?;
        let mut ids:Vec<_>=raw.iter().filter(|v|valid(v)).map(|v|v.as_str().unwrap().to_owned()).collect();
        ids.drain(..ids.len().saturating_sub(1000));
        Ok(Self::new(ids))
    }
    pub fn unread(&self,row:&V)->bool{
        !row["ackId"].as_str().is_some_and(|id|self.1.contains(id))
    }
}
mod save;
