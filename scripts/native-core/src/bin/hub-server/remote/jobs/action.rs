use super::*;
mod heartbeat;
mod release;
pub(super) fn change(st:&mut V,op:&str,b:&V,now:u64)->Result<V>{
    if op=="toggle"{
        let k=b["key"].as_str().ok_or(INVALID)?;
        if request::key(k)?!=k&&!registry::id(k){return Err(INVALID)}
        let value=b["enabled"].as_bool().ok_or(INVALID)?;
        if st["resources"].is_null(){st["resources"]=json!({})}
        if !st["resources"].is_object(){return Err(IO)}
        st["resources"][k]=json!({"enabled":value,"at":now});
        return Ok(json!({"ok":true,"key":k,"enabled":value}))
    }
    let top=rows(&st["tickets"]).iter().map(|t|num(&t["priority"])).max().unwrap_or(0);
    let id=text(&b["id"]);
    if id.is_empty(){return Err(INVALID)}
    let t=st["tickets"].as_array_mut().ok_or(IO)?.iter_mut().find(|x|x["id"]==id).ok_or(UNKNOWN)?;
    let waiting=t["status"]=="waiting";
    let active=t["status"]=="granted";
    match op{
        "priority" if waiting=>t["priority"]=top.checked_add(1).ok_or(IO)?.into(),
        "est" if active||waiting=>{
            let mins=if b["until"].is_null(){parse::duration(&b["est"])?}else{parse::until(&b["until"],t,now)?};
            t["estMin"]=mins.into()
        }
        "heartbeat" if active=>heartbeat::set(t,b,now)?,
        "heartbeat"=>{},
        "release"=>release::finish(t,b,now)?,
        _=>return Err(STALE)
    }
    Ok(json!({"ok":true,"id":id,"status":t["status"],"estMin":t["estMin"]}))
}
