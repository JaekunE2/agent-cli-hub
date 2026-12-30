use super::*;
use crate::schedule::storage::digest;
pub(crate) fn card(pid:&str,key:&str,prompt:&str,version:Option<&str>)->Result<(V,bool)>{
    if key.len()!=32||!key.bytes().all(|b|matches!(b,b'0'..=b'9'|b'a'..=b'f'))||
        prompt.is_empty()||prompt.encode_utf16().count()>6000{return Err(INVALID)}
    let _lock=sessions::WRITE.write().map_err(|_|IO)?;
    let (file,mut data)=transaction::open()?;
    let i=rows(&data["projects"]).iter().position(|p|p["id"]==pid).ok_or(UNKNOWN)?;
    let p=&data["projects"][i];
    let version=version.unwrap_or(text(&p["currentVersion"])).to_owned();
    let hash=digest(json!(["",version,"register",prompt]).to_string().as_bytes());
    let old=&data["links"][pid]["improvements"][key];
    if !old.is_null(){
        if old["digest"]!=hash{return Err(STALE)}
        let mut out=old.clone();
        out.as_object_mut().ok_or(IO)?.remove("digest");
        return Ok((out,false))
    }
    let p=&mut data["projects"][i];
    append(p,key,prompt,&version)?;
    let at=now().max(p["updatedAt"].as_u64().unwrap_or_default().saturating_add(1));
    p["updatedAt"]=json!(at);
    p["revision"]=json!(p["revision"].as_u64().unwrap_or(0).checked_add(1).ok_or(IO)?);
    portable::clean(&json!([p]),0).map_err(|_|INVALID)?;
    let mut out=json!({"id":key,"taskId":key,"state":"registered","at":at});
    let link=&mut data["links"][pid];
    if link.is_null(){*link=json!({"ids":[]})}
    if !link.is_object()||!link["improvements"].is_null()&&!link["improvements"].is_object(){return Err(IO)}
    out["digest"]=json!(hash);
    link["improvements"][key]=out.clone();
    file.save(&data)?;
    store::invalidate();
    out.as_object_mut().unwrap().remove("digest");
    Ok((out,true))
}
pub(super) fn append(p:&mut V,key:&str,prompt:&str,version:&str)->Result<()>{
    if p["archivedAt"].as_u64().unwrap_or(0)>0||rows(&p["tasks"]).iter().any(|r|r["id"]==key){return Err(STALE)}
    let title=prompt.lines().next().unwrap_or("").chars().take(100).collect::<String>();
    let task=json!({"id":key,"title":title,"detail":prompt,"kind":"dev","stage":"planned",
        "termId":"","after":[],"version":version,"autoExclude":true});
    p["tasks"].as_array_mut().ok_or(IO)?.push(task);
    Ok(())
}
