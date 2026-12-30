use super::*;
fn bound(t:&V,r:&V)->bool{
    r["sessionId"]==t["lastSessionId"]&&r["termId"]==t["lastRun"]["termId"]&&r["startedAt"]==t["lastRun"]["startedAt"]
}
pub(in crate::projects) fn identify(t:&V,m:&V)->V{
    let Some(row)=rows(&t["cardReplyChanges"]).iter().rev().find(|r|
        r["ts"]==m["ts"]&&bound(t,r)&&r["digest"]==fingerprint(text(&m["text"])))else{return V::Null};
    row["requestId"].clone()
}
pub(in crate::projects) fn read(p:&V,t:&V,sid:&str,q:&Params,token:&str)->Option<V>{
    let id=q.get("requestId")?;
    if id.len()!=32||!id.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase())||
        q.get("sessionId")?!=sid||sid!=text(&t["lastSessionId"])||q.get("termId")?!=text(&t["lastRun"]["termId"]){return None}
    let row=rows(&t["cardReplyChanges"]).iter().find(|r|r["requestId"]==*id&&bound(t,r))?;
    let folder=writer::folder(p,t)?;
    git::compare(folder.to_str()?,&row["before"],&row["after"],token)
}
pub(in crate::projects::edit::run) fn attach(t:&mut V,answer:&V)->bool{
    let pair=&answer["replyChanges"];
    if !pair.is_object()||!bound(t,pair){return false}
    let old=rows(&t["cardReplyChanges"]);
    if old.iter().any(|r|r["requestId"]==pair["requestId"]){return false}
    let mut items=old[old.len().saturating_sub(19)..].to_vec();
    items.push(pair.clone());
    t["cardReplyChanges"]=V::Array(items);
    true
}
