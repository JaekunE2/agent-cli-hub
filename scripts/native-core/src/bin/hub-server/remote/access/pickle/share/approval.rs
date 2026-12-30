use super::*;
mod monitor;
pub(in crate::remote::access::pickle) use monitor::start;
fn ticket(id:&str)->Result<File>{
    if !id.starts_with(['S','H'])||id.len()<2||id.len()>22||!id[1..].bytes().all(|b|b.is_ascii_digit()){return Err(INVALID)}
    #[cfg(test)]let dir=root_path()?.join("approvals");
    #[cfg(not(test))]let dir=PathBuf::from("approvals");
    File::open(dir.join(format!("pickle-{id}.json")))
}
fn kind(id:&str)->&'static str{if id.starts_with('S'){"pickle-session"}else{"pickle-handoff"}}
fn seal(r:&V)->Result<String>{
    let cfg=settings::load()?;
    Ok(crate::hex(&Sha256::digest(json!([r,cfg["sessionCwd"],cfg["sessions"]]).to_string())))
}
pub(super) fn ask(h:&Hub,r:&V,prompt:&str)->Result<()>{
    let id=text(&r["id"]);
    let path=ticket(id)?;
    if path.read()?.is_some(){return Err(COLLISION)}
    let detail=crate::redaction::clean(&clean(prompt,900),&h.auth.token);
    let title=crate::redaction::clean(text(&r["title"]),&h.auth.token);
    let title=format!("피클 {id} · {title}");
    path.save(&json!({"status":"pending","type":kind(id),"title":title,"detail":detail,"requester":"pickle",
        "createdAt":r["createdAt"],"ttlMs":86400000,"seal":seal(r)?}))
}
fn same(v:&V,r:&V)->bool{
    v["requester"]=="pickle"&&v["type"]==kind(text(&r["id"]))&&v["createdAt"]==r["createdAt"]&&
        seal(r).is_ok_and(|s|v["seal"]==s)
}
pub(super) fn resolve(r:&V,next:&str)->Result<()>{
    let path=ticket(text(&r["id"]))?;
    let Some(mut v)=path.read()?else{return Ok(())};
    if !same(&v,r){
        if next=="approved"{return Err(COLLISION)}
        return Ok(())
    }
    if v["status"]==next{return Ok(())}
    if v["status"]!="pending"{
        if next=="approved"{return Err(COLLISION)}
        return Ok(())
    }
    v["status"]=next.into();v["decidedAt"]=iso().into();v["decidedBy"]="hub".into();
    path.save(&v)
}
#[cfg(test)]mod tests;
#[cfg(test)]pub(in crate::remote::access::pickle) use tests::verify;
