use super::*;
pub(super) fn once(h:&Hub,id:&str,w:&V,list:&[V])->Result<bool>{
    let t=list.iter().find(|t|share::label(t)==w["term"]).ok_or(ABSENT)?;
    let db=get()?;
    if !rows(&db["watchers"][id]).contains(w){return Ok(false)}
    let it=find(&db,id)?;
    if it["status"]=="dropped"{return Ok(false)}
    let q=message(it,w,t)?;
    if t["needsInput"]==true{return Ok(true)}
    let (code,Json(out))=Handle::current().block_on(crate::chat::run(h.clone(),"send",q,false));
    Ok(!code.is_success()||out["ok"]!=true)
}
pub(super) fn finish(id:&str,w:&V,failed:bool)->Result<bool>{
    let _guard=WRITE.lock().map_err(|_|IO)?;
    let mut db=get()?;
    let Some(saved)=db["watchers"][id].as_array_mut().and_then(|entries|entries.iter_mut().find(|entry|*entry==w))else{return Ok(false)};
    let next=w["tries"].as_u64().unwrap_or(0).saturating_add(1);
    let retry=failed&&next<10;
    if retry{saved["tries"]=next.into()}else{
        let v=saved.as_object_mut().ok_or(IO)?;
        for k in ["deliveryId","at","tries"]{v.remove(k);}
    }
    file("tasks.json")?.save(&db)?;
    Ok(retry)
}
