use super::*;
use std::{collections::HashSet,ops::RangeInclusive};
use crate::schedule_read::summary::stamp;
mod repeat;
pub(super) use repeat::automatic;
pub(crate) fn add(data:&V,range:&RangeInclusive<i64>,add:&mut impl FnMut(V))->Vec<V>{
    let (Ok((_,apps)),Ok((_,history)))=(disk::snapshot("apps.json"),disk::snapshot("app-runs.json"))else{return vec![]};
    collect(data,range,add,&apps,&history)
}
fn collect(data:&V,range:&RangeInclusive<i64>,add:&mut impl FnMut(V),apps:&V,history:&V)->Vec<V>{
    let scheduled:HashSet<_>=rows(&data["runs"]).iter().filter_map(|r|r["id"].as_str()).collect();
    let active:HashSet<_>=rows(&data["schedules"]).iter().filter(|s|s["state"]!="archived")
        .filter_map(|s|Some((s["target"]["appId"].as_str()?,s["target"]["actionId"].as_str()?))).collect();
    let mut out=vec![];
    for app in rows(&apps["apps"]){
        let id=text(&app["id"]);
        if id.is_empty(){continue}
        let mut manual=HashMap::new();
        let mut seen=HashSet::new();
        for r in rows(&history[id]){
            let run=text(&r["runId"]);
            let action=text(&r["actionId"]);
            if !runs::matches_app(r,id)||scheduled.contains(run)||r["scheduled"]==true||
                action=="__setup__"||!run.is_empty()&&!seen.insert(run){continue}
            let Some(at)=stamp(&r["finishedAt"]).or_else(||stamp(&r["startedAt"])).filter(|t|range.contains(t))else{continue};
            add(json!({"at":at,"id":id,"kind":"apps","title":app["name"],"action":r["actionLabel"],"state":r["status"]}));
            if r["status"]!="ok"||!repeat::valid_id(run)||active.contains(&(id,action)){continue}
            let (n,last)=manual.entry(action).or_insert((0usize,at));
            *n+=1; *last=at.max(*last)
        }
        for act in rows(&app["actions"]){
            if let Some(&(count,last))=manual.get(text(&act["id"])){
                if let Some(item)=repeat::suggest(app,act,count,last){out.push(item)}
            }
        }
    }
    out.sort_by_key(|s|std::cmp::Reverse(s["last"].as_i64()));
    out.truncate(5);
    out
}
#[cfg(test)] mod tests;

