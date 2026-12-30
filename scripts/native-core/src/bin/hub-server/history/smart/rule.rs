use super::*;
use std::{collections::VecDeque,sync::Mutex};
struct Rule{session:String,scope:String,id:String,confirmed:bool,agy:bool}
static RULES:Mutex<VecDeque<Rule>>=Mutex::new(VecDeque::new());
fn setup(id:&str)->String{super::prompt::full(id,true)}
pub(crate) fn forget(sid:&str){
    if let Ok(mut all)=RULES.lock(){all.retain(|r|r.session!=sid)}
}
pub(super) fn observe(sid:&str,agent:&str,ack:Option<&str>){
    if let Ok(mut all)=RULES.lock(){
        if let Some(r)=all.iter_mut().find(|r|r.session==sid){
            r.confirmed=Some(r.id.as_str())==ack;
            r.agy=agent=="agy";
        }
    }
}
pub(crate) fn terminal(b:&V,id:&str)->String{
    let Some(sid)=b["expectedSessionId"].as_str()else{return setup(id)};
    let Some(term)=scalar(&b["id"]).filter(|s|s.len()<=32)else{return setup(id)};
    let Some(start)=scalar(&b["expectedStartedAt"]).filter(|s|s.len()<=24)else{return setup(id)};
    let scope=format!("{term}:{start}");
    let Ok(mut all)=RULES.lock()else{return setup(id)};
    let last=all.iter().position(|r|r.session==sid).and_then(|i|all.remove(i));
    let reuse=last.filter(|r|r.confirmed&&r.scope==scope);
    if all.len()>=128{all.pop_front();}
    all.push_back(Rule{session:sid.into(),scope,id:id.into(),confirmed:false,agy:false});
    match reuse{
        None=>setup(id),
        Some(r) if r.agy=>format!(" [Hub SMART {id}]{}",super::prompt::agy(id)),
        Some(_)=>format!(" [Hub SMART {id}]")
    }
}
#[cfg(test)]mod tests;

