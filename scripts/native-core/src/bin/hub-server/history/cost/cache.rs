use super::*;
use std::sync::{LazyLock,RwLock};
use std::collections::VecDeque;
type Usage=(&'static str,Summary,Option<(i32,Summary)>);
#[derive(Default)]
struct Cache{rows:HashMap<String,Usage>,order:VecDeque<String>,dirty:std::collections::HashSet<String>}
static CACHE:LazyLock<RwLock<Cache>>=LazyLock::new(Default::default);

pub(in crate::history) fn remember(src:&Source,usage:Option<&Counters>){
    let Ok(mut c)=CACHE.write()else{return};
    if let Some(value)=usage.and_then(|v|v.value){
        let today=usage.and_then(|v|{
            let day=today_key()?;
            Some((day,v.by_day.get(&day).copied().filter(|s|s.total>0)?))
        });
        let row=(src.agent,value,today);
        if !c.rows.contains_key(&src.id){
            if c.rows.len()>=4096{
                if let Some(old)=c.order.pop_front(){c.rows.remove(&old);c.dirty.remove(&old);}
            }
            c.order.push_back(src.id.clone());
        }
        let prev=c.rows.get(&src.id).copied();
        if prev.map(|r|(r.0,r.1))!=Some((src.agent,value)){
            c.dirty.insert(src.id.clone());
        }
        if prev!=Some(row){
            c.rows.insert(src.id.clone(),row);
        }
    }else if c.rows.remove(&src.id).is_some(){
        c.dirty.remove(&src.id);
        c.order.retain(|id|id!=&src.id);
    }
}
pub(super) fn lookup(id:&str)->Option<Usage>{CACHE.read().ok()?.rows.get(id).copied()}

pub(crate) fn claim(id:&str)->bool{CACHE.write().is_ok_and(|mut c|c.dirty.remove(id))}
pub(crate) fn retry<'a>(ids:impl Iterator<Item=&'a String>){
    if let Ok(mut c)=CACHE.write(){
        for id in ids{if c.rows.contains_key(id){c.dirty.insert(id.clone());}}
    }
}
pub(crate) fn entry(id:&str,prev:&V)->Option<(&'static str,V)>{
    let (agent,value,_)=lookup(id)?;
    Some((agent,project::merge(prev,Some(value))?.usage()))
}
pub(crate) fn annotate(v:&mut V){
    let Some(id)=v["sessionId"].as_str()else{return};
    let Some((agent,tokens,today))=lookup(id)else{return};
    if v["agent"].is_string()&&v["agent"]!=agent{return}
    let cur_day=today_key();
    let today_summary=today.and_then(|(d,s)|(cur_day==Some(d)).then_some(s));
    if let Some(cost)=tokens.view_with_today(agent,today_summary){v["tokenCost"]=cost}
}
