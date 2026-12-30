use super::*;
pub(super) fn pending(m:&V)->bool{matches!(text(&m["status"]),"delivered"|"manual_ack"|"in_progress")}
pub(super) fn expire(c:&mut Room)->Result<bool>{
    let mut changed=false;
    for m in list(&mut c.b["messages"])?{
        if pending(m)&&m["expiresAt"].as_u64().is_some_and(|at|at>0&&at<c.at){
            m["status"]=json!("expired");
            m["expiredAt"]=json!(c.at);
            m["updatedAt"]=json!(c.at);
            changed=true;
        }
    }
    Ok(changed)
}
pub(super) fn change(c:&mut Room,id:&str,b:&V,stop:bool)->Result<V>{
    let mut out=vec![];
    let mut found=false;
    for m in list(&mut c.b["messages"])?.iter_mut().filter(|v|v["threadId"]==id){
        found=true;
        if stop{
            if pending(m)||m["status"]=="held"{
                m["status"]=json!("stopped");
                m["stopReason"]=json!(clip(&b["reason"],200));
                m["stoppedByUser"]=json!(true);
                m["updatedAt"]=json!(c.at);
            }
        }else if m["status"]=="held"{
            if !m["delivery"].is_object(){return Err(storage())}
            m["status"]=json!(if m["delivery"]["manualAckRequired"]==true{"manual_ack"}else{"delivered"});
            m["maxRounds"]=json!((m["maxRounds"].as_u64().unwrap_or(4).min(12)+
                b["extraRounds"].as_u64().unwrap_or(2).clamp(1,12)).min(12));
            m["delivery"]["deliveredAt"]=json!(c.at);
            m["updatedAt"]=json!(c.at);
            m["expiresAt"]=json!(c.at+1_800_000);
            for k in ["holdReason","holdMessage"]{m.as_object_mut().ok_or_else(storage)?.remove(k);}
        }else{continue}
        out.push(m.clone())
    }
    if !found{return Err(missing())}
    Ok(json!({"items":out}))
}
pub(super) fn usage(rows:&[&V])->usize{
    rows.iter().flat_map(|r|[text(&r["body"]),text(&r["subject"])])
        .map(|s|s.encode_utf16().count()).sum()
}
