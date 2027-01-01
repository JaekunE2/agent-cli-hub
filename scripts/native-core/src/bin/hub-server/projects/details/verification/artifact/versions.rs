use super::*;
use super::super::contract::EvidenceTier;

pub(super) fn mark(row:&mut V,current:bool){
    row["current"]=json!(current);
    let tier=if !current{EvidenceTier::Prepared}else if row["status"]=="pass"{
        EvidenceTier::Verified
    }else{EvidenceTier::Observed};
    row["evidenceTier"]=tier.as_str().into();
}

pub(super) fn history_for(sid:&str)->Vec<V>{
    let all=policy::load(history::FILE).unwrap_or_default();
    rows(&all).iter().filter(|r|r["sid"]==sid&&matches!(text(&r["kind"]),"data"|"html"|"image"))
        .cloned().collect()
}

// Check only files with evidence, once per path. Never label an unchecked file as current.
pub(super) fn bind(sid:&str,records:&mut Vec<V>,items:&[V]){
    let mut budget=32*1024*1024u64;
    let mut checked=std::collections::HashMap::new();
    records.retain_mut(|r|{
        let Some(item)=items.iter().find(|i|i["path"]==r["path"])else{return false};
        let path=text(&item["path"]);
        let hash=checked.entry(path).or_insert_with(||{
            budget=budget.checked_sub(item["size"].as_u64()?)?;
            artifacts::content_sha256(sid,path)
        });
        let current=hash.as_deref().is_some_and(|v|r["contentSha256"]==v);
        mark(r,current);
        true
    });
}

pub(crate) fn describe(sid:&str,items:&mut[V]){
    let mut records=history_for(sid);
    if records.is_empty(){return}
    bind(sid,&mut records,items);
    for item in items{
        let mut matches=records.iter().filter(|r|r["path"]==item["path"]);
        if let Some(last)=matches.next(){
            let r=matches.find(|v|v["current"]==true&&last["current"]!=true).unwrap_or(last);
            item["verification"]=json!({"id":r["id"],"at":r["at"],"createdAt":r["createdAt"],
                "current":r["current"],"status":r["status"],"evidenceTier":r["evidenceTier"],
                "contentSha256":r["contentSha256"]});
            if r["current"]==true&&r["generationRunId"].is_string(){
                item["verification"]["generationRunId"]=r["generationRunId"].clone();
            }
        }
    }
}
