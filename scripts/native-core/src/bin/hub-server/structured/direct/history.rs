use super::*;
use crate::schedule::storage::digest;
mod disk;
mod cursor;
mod marks;
pub use disk::save;

pub fn valid(id:&str,prefix:&str)->bool {
    id.strip_prefix(prefix).is_some_and(|s| (1..=80).contains(&s.len()) &&
        s.bytes().all(|b|b.is_ascii_alphanumeric() || matches!(b,b'_'|b'-')))
}
fn term(v:&V)->String {v.as_u64().map_or_else(||text(v).to_owned(),|n|n.to_string())}
pub(super) fn keys(b:&V)->Result<Vec<String>> {
    let sid=text(&b["sessionId"]);
    let term=term(&b["termId"]);
    let mut out=vec![];
    if !sid.is_empty() {
        if !(8..=100).contains(&sid.len()) || !sid.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'_'|b'-')) ||
            crate::history::policy::read().ok_or(IO)?.hidden.contains(sid) ||
            crate::history::policy::archived().ok_or(IO)?.contains(sid) {return Err(MISSING)}
        out.push(sid.to_owned());
    }
    if !term.is_empty() {
        if term.len()>20 || !term.bytes().all(|c|c.is_ascii_digit()) {return Err(MISSING)}
        out.push(format!("term:{term}"));
    }
    Ok(out)
}
pub fn base(b:&V,item:&V,id:&str)->Result<V> {
    if !id.is_empty() && !valid(id,"dc-"){return Err(bad("잘못된 호출 ID입니다."))}
    let mut row=json!({"id":id,"sessionId":text(&b["sessionId"]),"termId":term(&b["termId"]),
        "agent":item["agent"],"afterIndex":item["afterIndex"].as_i64().unwrap_or(-1),
        "ts":num(&item["ts"]),"ms":num(&item["ms"]),"status":item["status"]});
    for (k,n) in [("model",120),("effort",30),("accountLabel",120),("question",2000),("reply",150000),("error",2000)]{
        row[k]=json!(text(&item[k]).chars().take(n).collect::<String>());
    }
    Ok(row)
}
// Transcript reads may only include the indexed session, never a caller-supplied terminal.
pub(crate) fn attach_direct(q:Params,page:&mut V) {
    let Some(id)=q.get("id") else{return};
    let path=format!("data/direct-calls/{}.json",digest(id.as_bytes()));
    if crate::history::files::plain(Path::new(&path)).is_none(){return}
    let Ok(scope)=keys(&json!({"sessionId":id})) else{return};
    let Ok(V::Object(mut fields))=disk::update(scope,q) else{return};
    if let Some(out)=page.as_object_mut(){
        fields.remove("ok");
        out.extend(fields);
    }
}
pub fn publish(h:&Hub,b:&V) {
    crate::events::publish(&h.bus,"direct",&json!({"sessionId":b["sessionId"],"termId":b["termId"]}));
}
pub async fn get(Query(q):Query<Params>,headers:HeaderMap)->Reply {
    reply(spawn_blocking(move||{
        local(&headers)?;
        let scope=keys(&json!({"sessionId":q.get("id"),"termId":q.get("termId")}))?;
        disk::update(scope,q)
    }).await.unwrap_or(Err(IO)))
}
pub async fn post(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply {
    reply(spawn_blocking(move||{
        local(&headers)?;
        disk::post(&b)?;
        publish(&h,&b);
        Ok(json!({"ok":true}))
    }).await.unwrap_or(Err(IO)))
}
