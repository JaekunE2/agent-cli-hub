use super::*;
pub(super) fn id(r:&V)->Option<&str>{
    let v=text(&r["deliveryId"]).strip_prefix("card-")?;
    (v.len()==32&&v.bytes().all(|b|b.is_ascii_hexdigit())).then_some(v)
}
pub(super) fn push(doc:&mut V,req:&V,state:&str){
    let mut list=vec![json!({"deliveryId":req["deliveryId"],"at":now(),"state":state,
        "fingerprint":digest(text(&req["text"]).as_bytes())})];
    list.extend(rows(&doc["projectCardReceipts"]).iter().filter(|r|r["deliveryId"]!=req["deliveryId"]).take(63).cloned());
    doc["projectCardReceipts"]=json!(list)
}
pub(super) fn previous<'a>(doc:&'a V,b:&V)->Option<&'a V>{
    rows(&doc["projectCardReceipts"]).iter().find(|r|id(r)==id(b))
}
pub(super) fn check(doc:&V,b:&V,mode:&str)->Result<Option<&'static str>>{
    let Some(row)=previous(doc,b)else{return Ok(None)};
    if mode!="cancel"&&mode!="release"&&row["fingerprint"]!=digest(text(&b["text"]).as_bytes()){return Err(CONFLICT)}
    Ok(match text(&row["state"]){
        "accepted" if mode!="cancel"=>Some("accepted"),
        "skipped"=>Some("skipped"),
        "queued" if !matches!(mode,"cancel"|"release")=>Some("queued"),
        "queued"=>None,
        _=>return Err(CONFLICT)
    })
}
pub(super) fn list(doc:&V)->V{
    V::Array(rows(&doc["projectCardReceipts"]).iter().take(20).filter_map(|r|{
        let state=text(&r["state"]);
        if !matches!(state,"accepted"|"skipped"|"queued"){return None}
        Some(json!({"requestId":id(r)?,"at":num(&r["at"]),"state":state,"slotWait":state=="queued"}))
    }).collect())
}
