use super::*;
use std::collections::{BTreeSet,HashSet};
use crate::history::{catalog,policy};

fn term(t:&V)->String{format!("term:{}",text(&t["id"]))}
fn key(t:&V)->String{
    let sid=text(&t["sessionId"]);
    if sid.is_empty(){term(t)}else{format!("sid:{sid}")}
}

// Mirror the sidebar: a direct assignment wins over an inherited window group.
fn owner<'a>(mut t:&'a V,terms:&'a [V],map:&'a V)->Option<&'a str>{
    let mut seen=HashSet::new();
    while seen.insert(text(&t["id"])){
        if let Some(id)=map[key(t)].as_str().or_else(||map[term(t)].as_str()){return Some(id)}
        let link=&t["windowParent"];
        let sid=text(&link["sessionId"]);
        let tid=text(&link["termId"]);
        if tid.is_empty()&&sid.is_empty(){break}
        let mut parents=terms.iter().filter(|p|(sid.is_empty()||p["sessionId"]==sid)&&
            (tid.is_empty()||p["id"]==tid&&p["startedAt"].is_u64()&&p["startedAt"]==t["parentStartedAt"]));
        let parent=parents.next()?;
        if parents.next().is_some(){break}
        t=parent;
    }
    None
}
pub(super) fn keys(group:&str,map:&V,terms:&[V])->BTreeSet<String>{
    let mut set:BTreeSet<_>=map.as_object().into_iter().flatten()
        .filter(|(_,v)|**v==group).map(|(k,_)|k.clone()).collect();
    for t in terms{
        set.remove(&term(t));
        if owner(t,terms,map)==Some(group){set.insert(key(t));}
    }
    set
}

fn protected(t:&V)->bool{
    !t["projectTask"].is_null()||["operator","remoteRun","projectMerge","research","appSession"]
        .iter().any(|k|t[*k]==true)
}
pub(super) fn resolve(name:&str,terms:&[V],policy:&policy::Policy,archived:&HashSet<String>)->Result<scope::Scope>{
    let miss="SESSION_READ_ONLY";
    let target=if let Some(sid)=name.strip_prefix("sid:"){
        if policy.hidden.contains(sid)||policy.owners.contains_key(sid)||archived.contains(sid){return Err(miss)}
        let mut known=None;
        for t in terms.iter().filter(|t|t["sessionId"]==sid){
            if protected(t){return Err(miss)}
            let k=scope::native(t).ok_or(miss)?;
            if known.replace(k.clone()).is_some_and(|last|last!=k){return Err("SESSION_AMBIGUOUS")}
        }
        known.or_else(||catalog::current(sid).map(|s|format!("session:{}:{sid}",s.agent))).ok_or(miss)?
    }else{
        if !terms.iter().any(|t|term(t)==name&&!protected(t)){return Err(miss)}
        name.into()
    };
    scope::resolve(&target,terms)
}
