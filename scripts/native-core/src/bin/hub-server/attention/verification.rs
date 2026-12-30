use super::*;
use crate::history::policy;
use std::collections::HashSet;

pub(super) fn notices()->Vec<V>{
    let Some(data)=policy::load("data/verification-runs.json")else{return vec![]};
    let Some(runs)=data.as_array().filter(|a|!a.is_empty())else{return vec![]};
    let mut seen=HashSet::new();
    let mut projects=None;
    let mut hidden=None;
    runs.iter().filter_map(|r|{
        if !r["candidateId"].is_null()||!matches!(r["status"].as_str(),Some("pass"|"fail"))||
            !seen.insert(r["group"].as_str()?)||r["status"]!="fail"{return None}
        let event=r["id"].as_str()?;
        if r["kind"]=="behavior"{
            let id=r["project"].as_str()?;
            let data=projects.get_or_insert_with(||policy::load("data/projects.json").unwrap_or_default());
            let list=data.as_array().or_else(||data["projects"].as_array())?;
            let p=list.iter().find(|p|p["id"]==id)?;
            let task=p["tasks"].as_array()?.iter().find(|t|t["id"]==r["task"])?;
            return Some(identify(json!({"kind":"projects","id":id,"task":task["id"],"version":task["version"],
                "event":event,"title":r["criteria"]["behavior"],"reason":"사용자 동작 검증 실패"})))
        }
        let sid=r["sid"].as_str()?;
        if !crate::history::files::valid(sid)||hidden.get_or_insert_with(policy::read).as_ref()?.hidden.contains(sid){return None}
        let title=Path::new(r["path"].as_str()?).file_name()?.to_str()?;
        Some(identify(json!({"kind":"recent","id":sid,"at":r["at"].as_u64()?,"event":event,
            "title":title,"reason":"산출물 검증 실패"})))
    }).collect()
}
