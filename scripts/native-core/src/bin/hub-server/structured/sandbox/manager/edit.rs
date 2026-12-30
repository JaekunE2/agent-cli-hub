use super::*;
pub(super) fn apply(rt:&impl Runtime,db:File,mut profiles:Vec<V>,chat:&V,b:&V,max:u64)->Result<Option<V>>{
    let action=text(&b["action"]);
    if action=="create"{
        if profiles.len()>=256{return Err(INVALID)}
        let mut row=profile::details(b,chat,&V::Null,max)?;
        row["id"]=json!(uuid()?);
        profiles.push(row);
        db.save(&V::Array(profiles))?;
        return Ok(None)
    }
    if action=="connect-running" {
        let list=rt.list()?;
        let [id]=list.as_slice() else{return Err(BUSY)};
        if !profiles.iter().any(|p|p["vmId"]==id.as_str()){return Err(UNMANAGED)}
        rt.connect(id)?;
        return Ok(None)
    }
    let i=profiles.iter().position(|p|p["id"]==b["profileId"]).ok_or(INVALID)?;
    let p=&profiles[i];
    if action=="download"{return Ok(Some(json!({"xml":profile::xml(p,max)?})))}
    if !matches!(action,"edit"|"delete"|"start"|"stop"|"connect"|"probe"){return Err(INVALID)}
    if matches!(action,"stop"|"delete") && b["confirmed"]!=true{return Err(bad("종료 또는 삭제를 확인하세요."))}
    let vm=text(&p["vmId"]);
    let active=if !vm.is_empty() || action=="start"{rt.list()?}else{vec![]};
    let running=active.iter().any(|id|id==vm);
    match action{
        "start"=>{
            if !active.is_empty(){return Err(BUSY)}
            let xml=profile::xml(p,max)?;
            let new=uuid()?;
            profiles[i]["vmId"]=json!(new);
            db.save(&V::Array(profiles))?;
            rt.start(&new,&xml)?;
            return Ok(None)
        }
        "connect" if running=>{rt.connect(vm)?;return Ok(None)}
        "probe" if running=>return Ok(Some(json!({"probe":{"roundTripMs":rt.probe(vm)?}}))),
        "stop"=>{
            if running{rt.stop(vm)?}
            profiles[i].as_object_mut().ok_or(INVALID)?.remove("vmId");
        }
        "delete" if !running=>{profiles.remove(i);}
        "edit" if !running=>{
            let mut updated=profile::details(b,chat,p,max)?;
            updated["id"]=p["id"].clone();
            profiles[i]=updated;
        }
        _=>return Err(BUSY),
    }
    db.save(&V::Array(profiles))?;
    Ok(None)
}
