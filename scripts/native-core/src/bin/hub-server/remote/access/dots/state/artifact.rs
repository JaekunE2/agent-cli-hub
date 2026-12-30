use super::*;
use crate::store::artifacts;
use std::io::Read;
mod create;
mod search;
const LIMIT:usize=24000;
const INVALID_FILE:Error=(Code::BAD_REQUEST,"파일명과 24 KB 이하의 텍스트 산출물이 필요합니다.");
fn allowed(path:&Path)->bool{
    let ext=path.extension().and_then(|s|s.to_str()).unwrap_or("").to_ascii_lowercase();
    matches!(&*ext,"md"|"txt"|"csv"|"tsv"|"json")
}
fn digest(v:&V)->String{crate::hex(&Sha256::digest(v.to_string()))}
fn items(t:&V)->Result<V>{
    let sid=text(&t["sessionId"]);
    let key=if sid.is_empty(){format!("term:{}:{}",id(t),t["startedAt"])}else{sid.into()};
    artifacts::trace(&key).ok_or(IO)
}
fn list(t:&V,pattern:&str)->Result<Vec<V>>{
    let q=pattern.trim().to_lowercase();
    Ok(rows(&items(t)?["items"]).iter().filter(|i|text(&i["name"]).to_lowercase().contains(&q)).take(30)
        .map(|i|json!({"id":digest(&json!([i["path"]])),"name":i["name"],"kind":i["kind"],"size":i["size"]})).collect())
}
pub(super) fn run(h:&Hub,b:&V)->Result<V>{
    let terms=live(h)?;
    let d=db()?;
    if b["action"]=="search"{return search::search(b,&d,&terms)}
    let mut t=query::target(&terms,b)?.ok_or(MISSING_TERM)?;
    if !permitted(&d,&t){return Err(DENIED)}
    t["id"]=id(&t).into();
    let mut result=match text(&b["action"]){
        "list"=>json!({"items":list(&t,text(&b["name"]))?}),
        "create"=>create::make(&t,b)?,
        "read"=>search::read(&t,text(&b["id"]))?,
        _=>return Err(INVALID)
    };
    if !permitted(&db()?,&t){return Err(DENIED)}
    crate::library::remote::redact(&mut result,&h.auth.token);
    crate::relay::redact(&mut result);
    result["ok"]=true.into();
    result["termId"]=t["id"].clone().into();
    Ok(result)
}
