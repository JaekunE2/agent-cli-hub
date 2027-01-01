use super::*;
mod receipt;
mod quote;
pub use receipt::{seen,remember,lookup,settle};
pub use quote::format;

pub fn revision(doc: &V,b: &V) -> Result<()> {
    if b["revision"].as_u64() != Some(rows(&doc["messages"]).len() as u64) {return Err(CONFLICT)}
    Ok(())
}

pub fn prepare(doc: &V,b: &V) -> Result<V> {
    let s = b["text"].as_str().ok_or_else(||bad("메시지를 입력하세요."))?;
    if s.encode_utf16().count()>100000 {return Err(bad("메시지는 최대 100,000자입니다."))}
    let images = if doc["projectReceipt"].is_string(){vec![]}else{images::references(doc,b)?};
    if s.trim().is_empty() && images.is_empty() {return Err(bad("메시지를 입력하세요."))}
    let prompt = if s.trim().is_empty() {"첨부한 이미지를 설명해 주세요."} else {s};
    let mut item = json!({"id":uuid()?,"text":prompt});
    if !images.is_empty() {item["imagePaths"]=json!(images)}
    if !b["quote"].is_null() {item["quote"] = quote::checked(doc,&b["quote"])?}
    if b["action"] == "dot-send" { item["origin"] = json!("dot") }
    if let Some(effort) = b.get("effort") {item["effort"] = effort.clone()}
    Ok(item)
}

pub fn start(doc: &mut V,item: V) -> Result<()> {
    if let Some(effort) = item.get("effort") {doc["effort"] = effort.clone()}
    let s = text(&item["text"]);
    if s.trim().is_empty() {return Err(bad("대기 메시지를 확인하세요."))}
    if text(&doc["title"]).is_empty() {
        doc["title"] = json!(s.trim().lines().next().unwrap_or("").chars().take(100).collect::<String>());
    }
    let id=match item["id"].as_str().filter(|id|crate::schedule::input::uuid(id)){
        Some(id)=>id.to_owned(),None=>uuid()?
    };
    let mut msg = json!({"id":id,"role":"user","text":s,"ts":now()});
    for key in ["quote","origin","imagePaths"] { if let Some(v) = item.get(key) {msg[key]=v.clone()} }
    doc["messages"].as_array_mut().ok_or(IO)?.push(msg);
    doc["status"] = json!("working");
    doc["error"] = json!("");
    doc["updatedAt"] = json!(now());
    Ok(())
}

pub fn dequeue(doc: &mut V) -> Result<bool> {
    if rows(&doc["queue"]).is_empty() {return Ok(false)}
    let item = doc["queue"].as_array_mut().ok_or(IO)?.remove(0);
    start(doc,item)?;
    Ok(true)
}
