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
    if b["action"] == "receipt" {return Err((Code::CONFLICT,"전송 기록을 확인할 수 없습니다."))}
    Ok(false)
}

pub fn remember(doc: &mut V,b: &V) {
    if b.get("deliveryId").is_none() {return}
    let at = now();
    let mut receipts = vec![json!({"id":b["deliveryId"],"hash":hash(b),"at":at})];
    receipts.extend(rows(&doc["receipts"]).iter().filter(|r|at.saturating_sub(num(&r["at"]))<604800000).cloned());
    doc["receipts"] = json!(receipts);
}
