use super::*;
use crate::schedule::storage::digest;
mod decide;
pub(super) use decide::{decide,external};

fn file(id:&str)->Result<File>{
    if id.is_empty()||id.len()>88||!id.bytes().all(|c|c==b'-'||c.is_ascii_alphanumeric()){return Err(BAD)}
    File::open(format!("approvals/{id}.json"))
}
fn fingerprint(c:&V,body:&V)->Result<String>{
    let md=reports::file(text(&reports::name(&body["reportMd"])),".md")?;
    let bytes=files::read(&md,4*1024*1024).map_err(|_|INVALID)?.ok_or(INVALID)?;
    Ok(digest(json!([c,body,digest(&bytes)]).to_string().as_bytes()))
}

pub(super) fn ask(s:&mut V,c:&V,kind:&str,title:String,body:V)->Result<()>{
    let pending=s["pending"].as_array_mut().ok_or(IO)?;
    let seal=fingerprint(c,&body)?;
    if pending.iter().any(|p|p["kind"]==kind&&p["seal"]==seal){return Ok(())}
    let id=format!("{kind}-{}",crate::schedule_write::new_uuid().map_err(|_|IO)?);
    let row=json!({"id":id,"kind":kind,"title":title,"payload":body,"at":crate::usage::millis(),"seal":seal});
    let request=file(&id)?;
    if request.read()?.is_some(){return Err(CONFLICT)}
    request.save(&json!({"requester":"hub-cleanup","type":kind,"status":"pending","title":title,
        "detail":body["brief"],"report":body["reportMd"],"ttlMs":259200000,"createdAt":now(),"seal":seal}))?;
    pending.push(row);
    save(s)
}
