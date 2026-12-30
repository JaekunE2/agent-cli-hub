use super::*;
pub fn save(h:&Hub,data:&mut V,version:String,item:&V,op:&str,now:i64)->Result<()>{
    let mut ids=vec![];
    let reason=match op{"archive"=>"ARCHIVED","pause"=>"PAUSED","hold" if item["held"]==true=>"HELD",_=>"SCHEDULE_CHANGED"};
    if !(op=="hold"&&item["held"]!=true){
        for r in data["runs"].as_array_mut().ok_or(BUSY)?{
            if r["scheduleId"]!=item["id"]||r["status"]!="queued"{continue}
            r["status"]=json!("cancelled");
            r["reason"]=json!(reason);
            r["finishedAt"]=json!(iso(now).map_err(|_|BUSY)?);
            r.as_object_mut().ok_or(BUSY)?.remove("cancelRequestedAt");
            ids.push(r["id"].clone());
        }
    }
    persist(h,data,version,item,ids)
}
pub fn persist(h:&Hub,data:&mut V,version:String,item:&V,ids:Vec<V>)->Result<()>{
    let seq=data["seq"].as_u64().ok_or(BUSY)?+1;
    data["seq"]=json!(seq);
    let raw=data.to_string();
    if raw.len() as u64>db::MAX{return Err(BUSY)}
    storage::schedule_publish(db::FILE.into(),raw,false,true,Some(version))
        .map_err(|e|if e=="SCHEDULE_CONFLICT"{CONFLICT}else{BUSY})?;
    manual::notify(data);
    crate::relay::board::activity::monitor::schedule(data,item,&ids);
    events::publish(&h.bus,"schedules.changed",&json!({"type":"schedules.changed","seq":seq,
        "scheduleIds":[item["id"]],"runIds":ids}));
    Ok(())
}
