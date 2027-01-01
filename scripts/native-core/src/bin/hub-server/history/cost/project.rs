use super::*;
use std::collections::HashSet;
mod group;
mod tree;
use group::{Bucket,Group};
pub(super) use group::merge;
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn label(v:&V)->Option<&str>{
    v.as_str().filter(|s|s.len()<=120&&!matches!(*s,"__proto__"|"constructor"|"prototype")&&
        !s.contains(['/', '\\', ':'])&&!s.chars().any(char::is_control))
}
fn summary(p:&V,link:&V,hidden:&HashSet<&str>,day:Option<i32>)->V{
    let tasks=rows(&p["tasks"]);
    let versions:HashMap<_,_>=tasks.iter().filter_map(|v|Some((label(&v["id"])?,label(&v["version"]).unwrap_or("")))).collect();
    let ids=rows(&p["sessionIds"]).iter().filter_map(V::as_str);
    let stored=&link["tokenLedger"];
    let mut counted=HashSet::new();
    let mut groups=Bucket::default();
    let mut by_version=HashMap::new();
    let mut by_task=HashMap::new();
    for id in ids.chain(stored.as_object().into_iter().flat_map(|m|m.keys().map(String::as_str))){
        if hidden.contains(id)||!counted.insert(id){continue}
        let prev=&stored[id];
        let now=cache::lookup(id);
        let agent=label(&prev["agent"]).or_else(||label(&link["agents"][id]))
            .filter(|a|matches!(*a,"codex"|"claude"|"agy"|"cursor"|"gemini"|"api")).or(now.map(|e|e.0)).unwrap_or("unknown");
        let usage=group::merge(prev,now.map(|e|e.1));
        let today=now.and_then(|e|e.2).and_then(|(d,v)|(Some(d)==day).then_some(v));
        let task=label(&prev["taskId"]).or_else(||label(&link["tasks"][id]));
        let role=label(&link["roles"][id]).filter(|r|matches!(*r,"execution"|"plan"|"review"|"retry"|"mixed"))
            .unwrap_or(if task.is_some(){"execution"}else{"unknown"});
        groups.add(role,agent,usage,today);
        if let Some(version)=task.and_then(|s|versions.get(s).copied()).or_else(||label(&link["versions"][id])){
            by_version.entry(version).or_insert_with(Bucket::default).add(role,agent,usage,today)
        }
        if let Some(id)=task{
            by_task.entry(id).or_insert_with(Group::default).add(agent,usage,today)
        }
    }
    let mut result=groups.view();
    result["byVersion"]=by_version.iter().map(|(k,v)|(k.to_string(),v.view())).collect();
    result["byTask"]=by_task.iter().map(|(k,v)|(k.to_string(),v.view())).collect();
    result["rollupByTask"]=tree::rollup(tasks,&versions,&by_task);
    result
}
pub(crate) fn decorate(projects:&mut[V]){
    if !projects.iter().any(|p|p["tokens"].is_object()){return}
    let Some(data)=crate::history::policy::load("data/projects.json")else{return};
    let day=today_key();
    let hidden=rows(&data["hidden"]).iter().filter_map(V::as_str).collect();
    for p in projects.iter_mut().filter(|p|p["tokens"].is_object()){
        if let Some(id)=label(&p["id"]){
            let link=&data["links"][id];
            if link.is_object(){p["tokens"]=summary(p,link,&hidden,day)}
        }
    }
}
