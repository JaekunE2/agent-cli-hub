use super::*;
type Reservation=std::result::Result<(V,V),Reply>;
pub(super) fn reserve(h:&Hub,b:&V)->Reservation{
    let pid=text(&b["projectId"]);
    let id=text(&b["requestId"]);
    let prompt=text(&b["prompt"]);
    let ver=text(&b["version"]);
    if b["action"]=="register"{
        let (out,changed)=register::card(pid,id,prompt,Some(ver)).map_err(deny)?;
        if changed{crate::events::publish(&h.bus,"projects",&json!({"projectId":pid}));}
        return Ok((out,V::Null))
    }
    let _lock=sessions::WRITE.write().map_err(|_|deny(IO))?;
    let (f,mut data)=transaction::open().map_err(deny)?;
    let i=rows(&data["projects"]).iter().position(|v|v["id"]==pid).ok_or_else(||deny(UNKNOWN))?;
    let link=&mut data["links"][pid];
    if link.is_null(){*link=json!({"ids":[]})}
    if !link.is_object()||!link["improvements"].is_null()&&!link["improvements"].is_object(){return Err(deny(IO))}
    let task=text(&b["taskId"]);
    let hash=crate::schedule::storage::digest(json!([task,ver,"run",prompt]).to_string().as_bytes());
    let prior=&link["improvements"][id];
    if !prior.is_null(){
        if prior["digest"]!=hash{return Err(deny(STALE))}
        if prior["state"]!="waiting"||task.is_empty(){return Ok((prior.clone(),V::Null))}
    }
    let at=prior["at"].as_u64().unwrap_or_else(now);
    let tid=if task.is_empty(){id}else{task};
    let receipt=json!({"id":id,"digest":hash,"taskId":tid,"at":at,"state":"starting"});
    link["improvements"][id]=receipt.clone();
    let p=&mut data["projects"][i];
    guard::check(p,b).map_err(deny)?;
    let job=draft::job(p,b,tid).map_err(deny)?;
    record::save(h,f,data,i).map_err(deny)?;
    Ok((receipt,job))
}
pub(super) fn finish(b:&V,r:V)->Result<V>{
    let _lock=sessions::WRITE.write().map_err(|_|IO)?;
    let (f,mut data)=transaction::open()?;
    let prev=&mut data["links"][text(&b["projectId"])]["improvements"][text(&b["requestId"])];
    if prev["digest"]!=r["digest"]||prev["state"]!="starting"||prev["at"]!=r["at"]{return Err(STALE)}
    *prev=r.clone();
    f.save(&data)?;
    store::invalidate();
    Ok(r)
}
