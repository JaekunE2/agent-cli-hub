use super::*;
pub(in crate::projects::edit::run) fn attach(data:&mut V,i:usize,j:usize,sid:&str)->Result<()>{
    let id=text(&data["projects"][i]["id"]).to_owned();
    if sid.is_empty()||rows(&data["hidden"]).iter().any(|s|s==sid)||data["links"].as_object().ok_or(IO)?
        .iter().any(|(k,l)|*k!=id&&rows(&l["ids"]).iter().any(|s|s==sid)){return Err(STALE)}
    let t=&mut data["projects"][i]["tasks"][j];
    t["lastSessionId"]=json!(sid);
    if !t["nativeLaunch"].is_object(){append(t,"writing",false)}
    let run=if t["nativeLaunch"].is_object(){&t["nativeLaunch"]}else{&t["lastRun"]};
    let agent=run["agent"].clone();
    let account=text(&run["account"]).to_owned();
    let task=t["id"].clone();
    let l=&mut data["links"][&id];
    if l.is_null(){*l=json!({})}
    if !l.is_object()||!l["tasks"][sid].is_null()&&l["tasks"][sid]!=task{return Err(IO)}
    if l["ids"].is_null(){l["ids"]=json!([])}
    let ids=l["ids"].as_array_mut().ok_or(IO)?;
    if !ids.iter().any(|s|s==sid){ids.push(json!(sid))}
    for (key,val) in [("tasks",task),("agents",agent),("accounts",json!(account))]{
        if l[key].is_null(){l[key]=json!({})}
        l[key].as_object_mut().ok_or(IO)?.insert(sid.to_owned(),val);
    }
    Ok(())
}
fn apply(h:&Hub,c:&V,term:&str,sid:&str,started:u64)->Result<()>{
    let _lock=sessions::WRITE.write().map_err(|_|IO)?;
    let (file,mut data)=transaction::open()?;
    let (i,j)=find(&data,c)?;
    let t=&data["projects"][i]["tasks"][j];
    let pending=t["nativeLaunch"].is_object();
    let r=if pending{&t["nativeLaunch"]}else{&t["lastRun"]};
    if r["termId"]!=term||!pending&&r["startedAt"]!=started||r["runId"]!=c["runId"]||!c["runId"].is_string(){
        return Err(STALE)
    }
    if t["lastSessionId"]==sid{return Ok(())}
    attach(&mut data,i,j,sid)?;
    let task=&mut data["projects"][i]["tasks"][j];
    if pending{
        if task["nativeLaunch"]["automatic"]==true{task["nativeLaunch"]["boundBeforeStart"]=json!(true)}
    }else{handoff::confirm(task)}
    save(h,file,data,i)
}
pub(crate) fn bind(h:&Hub,c:&V,term:&str,sid:&str,started:u64){
    if apply(h,c,term,sid,started).is_err(){eprintln!("Project session binding changed")}
}
