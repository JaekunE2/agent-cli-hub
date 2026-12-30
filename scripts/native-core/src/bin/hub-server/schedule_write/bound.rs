use super::*;
use crate::schedule_term;
pub fn find<'a>(terms:&'a [V],target:&V)->Result<&'a V>{
    let mut matching=terms.iter().filter(|t|schedule_term::matches(t,target));
    let term=matching.next().ok_or(("TARGET_MISSING","Live session not found"))?;
    if matching.next().is_some(){return Err(CONFLICT)}
    Ok(term)
}
pub fn bind(v:&mut V,terms:&[V],prev:&V)->Result<()>{
    let t=&v["target"];
    if !v["verification"].is_null()||
        (v["trigger"]["kind"]=="event"&&!matches!(v["trigger"]["event"].as_str(),Some("file"|"succeeded"|"failed"|"agent"|"gpu"|"chbook"|"issues"|"mrs")))||
        !schedule_term::prompt(v["prompt"].as_str().unwrap_or("")){
        return Err(("CAPABILITY_UNSUPPORTED","Invalid live schedule context"))
    }
    let term=find(terms,t)?;
    let old=&prev["target"];
    if old["termId"]==term["id"]&&!old["termStartedAt"].is_null()&&old["termStartedAt"]!=term["startedAt"]{
        return Err(CONFLICT)
    }
    let t=&mut v["target"];
    t["termId"]=term["id"].clone();
    t["sessionId"]=term["meta"]["sessionId"].clone();
    t["termStartedAt"]=term["startedAt"].clone();
    t["termPid"]=term["pid"].clone();
    if term["meta"]["cwd"].is_string(){t["cwd"]=term["meta"]["cwd"].clone()}
    super::manual::validate(v)
}
pub fn live(t:&V)->bool{
    t["termId"].is_string()&&t["sessionId"].is_string()&&t["termStartedAt"].is_u64()&&t["termPid"].is_u64()
}
