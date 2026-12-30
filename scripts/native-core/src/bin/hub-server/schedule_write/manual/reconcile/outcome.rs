use super::*;
pub fn expired(row:&V)->bool{
    let limit=row["timeoutSec"].as_i64().unwrap_or(900).clamp(30,3600)*1000;
    ms(&row["startedAt"]).is_none_or(|start|now().saturating_sub(start)>=limit)
}
pub fn observe(row:&V,term:Option<&V>)->Option<V>{
    let Some(t)=term else{return Some(V::Null)};
    let meta=&t["meta"];
    let receipt=&meta["scheduleReceipt"];
    let Some(at)=receipt["at"].as_u64()else{return Some(V::Null)};
    if receipt["ok"]!=true||receipt["runId"]!=row["id"]||t["lastInputAt"]!=at{return Some(V::Null)}
    let ended=meta["turnEndedAt"].as_u64().is_some_and(|n|n>at);
    if meta["turnStoppedAt"].as_u64().is_some_and(|n|n>=at)||ended&&meta["turnAborted"]==true{
        return Some(json!({"aborted":true}))
    }
    if ended&&t["lastOutputAt"].as_u64().is_some_and(|n|n>=at){
        return Some(json!({"done":true}))
    }
    if expired(row){
        return Some(V::Null)
    }
    (row["status"]=="starting").then(||receipt.clone())
}
pub fn apply(r:&mut V,event:&V)->Result<bool>{
    if event["ok"]==true&&event["runId"]==r["id"]{
        if r["status"]=="running"{return Ok(false)}
        r["status"]=json!("running");
        r["deliveredAt"]=event["at"].clone();
        return Ok(true)
    }
    let (status,reason)=if event["done"]==true{("succeeded",V::Null)}
        else if event["aborted"]==true{("interrupted",json!("USER_ABORTED"))}
        else if event["refused"]==true{("failed",json!("TARGET_UNAVAILABLE"))}
        else{("interrupted",json!("WORKER_UNCERTAIN"))};
    let at=now();
    r["status"]=json!(status);
    r["reason"]=reason;
    r["finishedAt"]=json!(iso(at).map_err(|_|BUSY)?);
    r["durationMs"]=json!((at-ms(&r["startedAt"]).ok_or(BUSY)?).max(0));
    Ok(true)
}
