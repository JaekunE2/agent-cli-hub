use super::*;
use sha2::{Digest,Sha256};

fn hash(b: &V) -> String {
    let q = &b["quote"];
    let quote = if q.is_null() { V::Null } else { json!([q["id"],q["index"],q["text"]]) };
    let mut fields = vec![&b["action"],&b["revision"],&b["text"],&b["effort"],&b["imagePaths"],&quote];
    if num(&b["settingsRevision"]) > 0 {fields.push(&b["settingsRevision"])}
    crate::hex(&Sha256::digest(json!(fields).to_string().as_bytes()))
}

pub fn seen(doc: &V,b: &V) -> Result<bool> {
    if b.get("deliveryId").is_none() && b["action"] != "receipt" {return Ok(false)}
    let id = text(&b["deliveryId"]);
    if !(16..=128).contains(&id.len()) || !id.bytes().all(|c|c.is_ascii_alphanumeric() || matches!(c,b'_'|b'-')) {
        return Err(bad("전송 식별자를 확인하세요."))
    }
    if let Some(previous) = rows(&doc["receipts"]).iter().find(|r|r["id"] == id) {
        if b["action"] != "receipt" && text(&previous["hash"]) != hash(b) {
            return Err((Code::CONFLICT,"다른 전송에 사용한 식별자입니다."))
        }
        return Ok(true)
    }
    if b["action"] == "receipt" && b["probe"]!=true {return Err((Code::CONFLICT,"전송 기록을 확인할 수 없습니다."))}
    Ok(false)
}

pub fn remember(doc: &mut V,b: &V,item:&V) {
    if b.get("deliveryId").is_none() {return}
    let at = now();
    let mut receipts = vec![json!({"id":b["deliveryId"],"hash":hash(b),"at":at,"jobId":item["id"]})];
    receipts.extend(rows(&doc["receipts"]).iter().filter(|r|at.saturating_sub(num(&r["at"]))<604800000).cloned());
    doc["receipts"] = json!(receipts);
}

pub fn settle(doc:&mut V,id:&V,state:&str){
    if !id.is_string(){return}
    if let Some(row)=doc["receipts"].as_array_mut().and_then(|list|list.iter_mut().find(|r|r["jobId"]==*id)){
        row["state"]=state.into();
    }
}

// A late read must describe this delivery, even after a queued turn has taken over.
pub fn lookup(doc:&V,b:&V)->Result<V>{
    let id=&b["deliveryId"];
    let mut out=json!({"deliveryId":id,"state":"unconfirmed"});
    if !seen(doc,b)?{return Ok(out)}
    let saved=rows(&doc["receipts"]).iter().find(|r|r["id"]==*id).ok_or(IO)?;
    let job=&saved["jobId"];
    if job.is_null(){
        out["state"]="accepted".into(); // Legacy receipts predate stable message IDs.
        return Ok(out)
    }
    if !crate::schedule::input::uuid(text(job)){return Err(IO)}
    out["jobId"]=job.clone();
    let state=match text(&saved["state"]){
        s@("done"|"failed"|"stopped"|"cancelled")=>s,
        _ if rows(&doc["queue"]).iter().any(|q|q["id"]==*job)=>"queued",
        _ if rows(&doc["messages"]).iter().any(|m|m["role"]=="user"&&m["id"]==*job)=>"accepted",
        _=>"unconfirmed"
    };
    out["state"]=state.into();
    Ok(out)
}
