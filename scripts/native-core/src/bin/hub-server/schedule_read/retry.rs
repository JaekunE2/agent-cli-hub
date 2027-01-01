use super::*;
use std::collections::HashSet;
pub fn candidates<'a>(items:&[V],runs:&'a[V])->HashMap<&'a str,&'a V>{
    let mut latest:HashMap<&str,&V>=HashMap::new();
    for r in runs{
        if r["reason"]=="WORKER_UNCERTAIN"||matches!(r["status"].as_str(),Some("starting"|"running"|"queued")){
            return HashMap::new()
        }
        if let Some(id)=r["scheduleId"].as_str(){
            let prev=latest.entry(id).or_insert(r);
            if history::key(r)>history::key(prev){*prev=r}
        }
    }
    let watched:HashSet<_>=items.iter().filter(|s|s["state"]=="active"&&s["trigger"]["event"]=="agent")
        .filter_map(|s|s["trigger"]["target"].as_str()).collect();
    let mut selected=HashMap::new();
    for s in items{
        let Some(id)=s["id"].as_str()else{continue};
        let Some(&r)=latest.get(id)else{continue};
        let t=&s["target"];
        // Only native, pre-delivery failures are safe to resubmit.
        if s["state"]=="archived"||s["held"]==true||r["status"]!="failed"||r["nativeDelivery"]!=true||
            !matches!(r["reason"].as_str(),Some("TARGET_MISSING"|"TARGET_UNAVAILABLE"))||
            !r["deliveredAt"].is_null()||!r["verificationStatus"].is_null()||r["scheduleRevision"]!=s["revision"]||
            r["targetSnapshot"]!=*t||!t["termPid"].is_u64()||!t["termStartedAt"].is_u64()||
            t["sessionId"].as_str().is_none_or(|sid|watched.contains(sid)){continue}
        if let Some(parent)=r["parentRunId"].as_str(){
            let source=r["parentScheduleId"].as_str().unwrap_or_default();
            if s["trigger"]["target"]!=source||latest.get(source).is_none_or(|p|p["id"]!=parent){continue}
        }
        if let Some(run)=r["id"].as_str(){selected.insert(run,r);}
    }
    selected
}
pub fn mark(body:&mut V,list:bool,items:&[V],runs:&[V]){
    let selected=candidates(items,runs);
    let Some(rows)=body["items"].as_array_mut()else{return};
    for item in rows{
        let row=if list{&mut item["lastRun"]}else{item};
        if let Some(obj)=row.as_object_mut(){
            obj.remove("retryable");
            if obj.get("id").and_then(V::as_str).is_some_and(|id|selected.contains_key(id)){
                obj.insert("retryable".into(),json!(true));
            }
        }
    }
}
