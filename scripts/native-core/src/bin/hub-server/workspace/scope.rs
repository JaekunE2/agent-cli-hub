use super::*;
use crate::history::{policy,catalog};
const MISSING:&str="SESSION_NOT_FOUND";
pub struct Scope{
    pub key:String,pub native:String,pub term:String,pub generation:V,
    pub cwd:String,pub applied:V,pub editable:bool,pub ambiguous:bool
}
fn valid(id:&str)->bool{
    (8..=100).contains(&id.len())&&id.bytes().all(|c|c.is_ascii_alphanumeric()||b"_-".contains(&c))
}
pub fn native(t:&V)->Option<String>{
    let agent=text(&t["agent"]);
    let sid=text(&t["sessionId"]);
    (matches!(agent,"codex"|"agy"|"claude"|"cursor")&&valid(sid))
        .then(||format!("session:{agent}:{sid}"))
}
pub fn resolve(key:&str,terms:&[V])->Result<Scope>{
    let term=if let Some(id)=key.strip_prefix("term:"){
        Some(terms.iter().find(|t|t["id"]==id&&id.bytes().all(|b|b.is_ascii_digit())&&
            t["startedAt"].as_u64().is_some_and(|n|n>0)).ok_or(MISSING)?)
    }else{None};
    let mut name=term.map(|t|native(t).unwrap_or_default()).unwrap_or_else(||key.to_owned());
    let mut links:Vec<_>=terms.iter().filter(|t|native(t).as_deref()==Some(name.as_str())).collect();
    if links.iter().any(|t|t["exited"].is_null()){links.retain(|t|t["exited"].is_null())}
    if term.is_some_and(|t|!links.contains(&t)){name.clear();links.clear()}
    let matched=term.or_else(||if links.len()==1{Some(links[0])}else{None});
    let t=matched.unwrap_or(&V::Null);
    let mut cwd=text(&t["cwd"]).to_owned();
    let mut editable=matched.is_some();
    if !name.is_empty(){
        let (agent,id)=name.strip_prefix("session:").and_then(|s|s.split_once(':')).ok_or(MISSING)?;
        if !matches!(agent,"codex"|"agy"|"claude"|"cursor")||!valid(id)||
            policy::read().ok_or(IO)?.hidden.contains(id){return Err(MISSING)}
        if term.is_none(){
            if let Some(src)=catalog::current(id){
                if src.agent!=agent{return Err(MISSING)}
                if let Some(info)=catalog::preview(&src){
                    cwd=info.cwd;
                    editable|=agent!="agy"||crate::history::agy::cli(id).is_some()
                }
            }else if links.is_empty(){return Err(MISSING)}
        }
    }else if term.is_none(){return Err(MISSING)}
    Ok(Scope{key:key.to_owned(),native:name,term:matched.map(|t|format!("term:{}",text(&t["id"]))).unwrap_or_default(),
        generation:t.get("folderGeneration").unwrap_or(&t["startedAt"]).clone(),cwd,applied:t["applied"].clone(),editable,ambiguous:links.len()>1})
}
