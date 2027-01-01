use super::{V,json,catalog,policy,Params,pack};
use std::{collections::HashSet,time::Instant};
pub(super) mod internal;
pub fn list(q:&Params,remote:bool,apps:&HashSet<String>,terms:&mut [V])->Option<V>{
    let t_start=Instant::now();
    let flag=|name:&str|q.get(name).is_some_and(|v|v=="1");
    let use_branches=flag("branches");
    let include_auto=flag("auto");
    let include_internal=flag("includeInternal");
    let limit=q.get("n").and_then(|v|v.parse::<usize>().ok()).unwrap_or(40).min(800);
    let cap=limit+limit.min(32);
    let agent=q.get("agent").map(String::as_str).unwrap_or("");
    let policy=policy::read()?;
    let archived=policy::archived()?;
    let grouped=policy::grouped()?;
    let mut sessions=vec![];
    let mut seen:HashSet<String>=HashSet::new();
    let mut scanned=0usize;
    let mut preview_us=0u64;
    let t_disc=Instant::now();
    let all=catalog::list(flag("fresh"))?;
    let discover_ms=t_disc.elapsed().as_millis() as u64;
    let active=super::model::active(terms);
    let mut extra_reads=16;
    let mut visit=|src:&super::Source|->Option<V>{
        let id=&src.id;
        if !seen.insert(id.clone()){return None}
        if !agent.is_empty()&&agent!=src.agent||policy.hidden.contains(id)||archived.contains(id){return None}
        let edge=if use_branches{policy.lineage(id)}else{V::Null};
        let parent=&edge["parent"];
        let count=edge["children"].as_array().map_or(0,Vec::len);
        scanned+=1;
        let t_prev=Instant::now();
        let info=catalog::recent(src,&mut extra_reads);
        preview_us+=t_prev.elapsed().as_micros() as u64;
        let info=info?;
        if info.gemini["cli"]==true{return None}
        let title=policy.title(id,&info);
        if title.is_empty()||info.auto&&!include_auto{return None}
        if !include_internal&&((remote&&info.cwd.contains(".hub-worktrees"))||apps.contains(id)
            ||info.cwd.split(['/', '\\']).any(|s|s.eq_ignore_ascii_case("store-apps"))
            ||internal::probe(src.agent,&info.cwd,&info.first,!info.title.is_empty()||title!=info.first)
            ||["Reply exactly HUB-","Create a proposed work plan only.","You are an independent automated reviewer",
                "Read the entire UTF-8 project task file at","[OpenClaw 비서 시스템 지침]"]
                .iter().any(|s|info.first.starts_with(s))){return None}
        let mtime=src.mtime.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis();
        let mut row=json!({"sessionId":id,"title":title,"agent":src.agent,"mtime":mtime,"auto":info.auto});
        if let Some(time)=info.last_user_at{row["lastUserAt"]=json!(time)}
        if src.agent=="gemini"{
            row["structured"]=json!(true);
            row["readOnly"]=json!(true);
            row["lastUserAt"]=info.gemini["updatedAt"].clone();
        }
        if let Some(owner)=policy.owners.get(id){row["projectId"]=json!(owner)}
        if !remote{
            row["cwd"]=json!(info.cwd);
            row["firstPrompt"]=json!(info.first);
        }
        if let Some(t)=active.get(id.as_str()).filter(|t|t["agent"]==src.agent){
            for key in ["model","effort"]{if t[key].is_string(){row[key]=t[key].clone()}}
        }else if let Some(hint)=&info.model{hint.apply(&mut row)}
        if remote{super::model::for_relay(&mut row)}
        if !parent.is_null()||count>0{
            row["branch"]=json!({"isBranch":!parent.is_null(),"parentSessionId":parent["parentSessionId"],
                "parentTitle":parent["parentTitle"],"childCount":count});
        }
        super::agy::describe(&mut row,&info,remote);
        super::cost::annotate(&mut row);
        Some(row)
    };
    for src in all.files.iter(){
        if sessions.len()>=cap{break}
        if let Some(row)=visit(src){sessions.push(row)}
    }
    if sessions.len()<2000&&(!grouped.is_empty()||use_branches){
        let mut extra:Vec<&str>=grouped.iter().map(String::as_str).collect();
        if use_branches{
            for b in policy.branches["branches"].as_array().into_iter().flatten(){
                if let Some(p)=b["parentSessionId"].as_str(){extra.push(p)}
                if let Some(c)=b["childSessionId"].as_str(){extra.push(c)}
            }
        }
        for id in extra{
            if sessions.len()>=2000{break}
            if let Some(src)=all.get(id){if let Some(row)=visit(src){sessions.push(row)}}
        }
    }
    sessions.sort_by_key(|r|std::cmp::Reverse(r["lastUserAt"].as_u64().or_else(||r["mtime"].as_u64())));
    let mut rank=0;
    sessions.retain(|r|{
        rank+=1;
        rank<=limit||r["branch"].is_object()||r["sessionId"].as_str().is_some_and(|id|grouped.contains(id))
    });
    if !remote{crate::workspace::display::annotate(&mut sessions,false)}
    let preview_ms=preview_us/1000;
    let total_ms=t_start.elapsed().as_millis() as u64;
    let slow_reason=if total_ms>=200{json!(if discover_ms>=preview_ms{"디스크 스캔"}else{"미리보기 파싱"})}else{V::Null};
    let mut result=json!({"sessions":sessions,"timing":{"discoverMs":discover_ms,"previewMs":preview_ms,"totalMs":total_ms,"scanned":scanned,"slowReason":slow_reason}});
    pack(&format!("recent:{remote}:{agent}:{limit}"),q,&mut result,"sessions");
    Some(result)
}
