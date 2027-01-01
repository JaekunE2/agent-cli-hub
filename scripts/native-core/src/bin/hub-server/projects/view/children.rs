use super::*;
use std::collections::BTreeMap;
use crate::schedule::storage::digest;
mod classify;
#[cfg(test)]mod tests;

fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}

fn result(task:&V)->V{
    let r=&task["lastRun"];
    let (state,reason)=classify::status(task);
    let stamp=json!([task["parentId"],task["id"],r["runId"],r["apiAttemptId"],r["fileRunId"],r["startedAt"]]);
    json!({"taskId":task["id"],"attempt":&digest(stamp.to_string().as_bytes())[..16],
        "status":state,"reason":reason,"endedAt":r["endedAt"],"startedAt":r["startedAt"]})
}

// Each source card holds its latest run. Replaying or reordering child events
// cannot append another summary or dispatch a new parent command.
pub(in crate::projects) fn collect(p:&V)->BTreeMap<String,V>{
    let mut groups=BTreeMap::<&str,BTreeMap<&str,V>>::new();
    for child in rows(&p["tasks"]){
        let (id,parent)=(text(&child["id"]),text(&child["parentId"]));
        if child["autoExclude"]==true||parent.is_empty()||id.is_empty()||id==parent{continue}
        let item=result(child);
        let slot=groups.entry(parent).or_default().entry(id).or_default();
        let order=|v:&V|(v["startedAt"].as_u64(),v["endedAt"].as_u64(),v.to_string());
        if slot.is_null()||order(&item)>order(slot){*slot=item}
    }
    groups.into_iter().map(|(id,list)|{
        let items=list.into_values().collect::<Vec<_>>();
        let mut counts=BTreeMap::<&str,usize>::new();
        for v in &items{*counts.entry(text(&v["status"])).or_default()+=1}
        let terminal=items.iter().all(|r|matches!(text(&r["status"]),"done"|"failed"|"cancelled"));
        let key=digest(json!([p["id"],id,items]).to_string().as_bytes());
        (id.to_owned(),json!({"id":key,"parentId":id,"terminal":terminal,"items":items,"counts":counts}))
    }).collect()
}

pub(super) fn attach(project:&mut V,source:&V){
    let mut groups=collect(source);
    if groups.is_empty(){return}
    if let Some(items)=project["tasks"].as_array_mut(){
        for parent in items{
            if let Some(summary)=groups.remove(text(&parent["id"])){parent["childResults"]=summary}
        }
    }
}
