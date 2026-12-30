use napi_derive::napi;
use serde_json::{json,Value as V};
use std::collections::HashSet;
fn wait(t:&V)->bool{
    t["stage"]!="done"&&(["reviewPaused","launchBlock","scopeAlert"].iter().any(|k|{
        let v=&t[*k];!v.is_null()&&v!=false&&v!=""&&v!=0
    })||matches!(t["reviewStatus"].as_str(),Some("awaiting-input"|"merge-blocked"|"error")))
}
fn ids(t:&V)->impl Iterator<Item=&str>{
    t["taskIds"].as_array().into_iter().flatten().filter_map(V::as_str)
}
#[napi]
pub fn project_cards(raw:String)->napi::Result<String>{
    let data:V=serde_json::from_str(&raw).map_err(|_|napi::Error::from_reason("invalid project"))?;
    let tasks=data["tasks"].as_array().ok_or_else(||napi::Error::from_reason("missing tasks"))?;
    let Some(history)=data["history"].as_array()else{
        let mut pending=vec![];
        let mut recent=vec![];
        for (i,t) in tasks.iter().enumerate(){
            if wait(t){pending.push(i)}else{recent.push(i)}
        }
        pending.extend_from_slice(&recent[recent.len().saturating_sub(80usize.saturating_sub(pending.len()))..]);
        return Ok(json!(pending).to_string())
    };
    let mut missing=HashSet::new();
    let mut waiting=vec![];
    for id in tasks.iter().filter(|t|wait(t)).filter_map(|t|t["id"].as_str()){
        if missing.insert(id){waiting.push(id)}
    }
    let mut pinned=HashSet::new();
    let mut used=HashSet::new();
    let mut cards=vec![];
    for t in history.iter().rev(){
        if missing.is_empty(){break}
        for id in ids(t){
            if missing.remove(id){
                pinned.insert(&t["id"]);
                if cards.len()<24{used.insert(id);cards.push((id,&t["id"]))}
            }
        }
    }
    let keep:Vec<_>=history.iter().enumerate().filter_map(|(i,t)|
        (i+80>=history.len()||t["blueprint"]==true||pinned.contains(&t["id"])).then_some(i)).collect();
    for i in keep.iter().rev(){
        if cards.len()==24{break}
        let t=&history[*i];
        for id in ids(t){
            if cards.len()==24{break}
            if used.insert(id){cards.push((id,&t["id"]))}
        }
    }
    Ok(json!({"turns":keep,"activityCards":cards,"waitingIds":waiting}).to_string())
}
