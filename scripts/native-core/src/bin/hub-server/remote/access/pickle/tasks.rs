use super::*;
mod change;
mod notify;
pub(super) use notify::start;
mod poll;
mod notes;
pub(super) use notes::transcript;
pub(super) use poll::{view,visit,due,interval};
pub(super) const STATUSES:[&str;5]=["open","doing","done","blocked","dropped"];
pub(super) fn term(t:&str)->bool{
    t.strip_prefix("t:").is_some_and(|n|!n.is_empty()&&n.len()<=16&&n.bytes().all(|b|b.is_ascii_digit()))
}
pub(super) fn get()->Result<V>{
    let mut v=data("tasks.json")?;
    if v.get("items").is_none(){v["items"]=json!([])}
    if !v["items"].is_array()||!v["visits"].is_null()&&!v["visits"].is_object(){return Err(IO)}
    Ok(v)
}
pub(super) fn find<'a>(db:&'a V,id:&str)->Result<&'a V>{
    let i=index(db,id)?;
    Ok(&db["items"][i])
}
fn index(db:&V,id:&str)->Result<usize>{
    let n=id.trim().trim_start_matches(['p','P']);
    if n.is_empty()||!n.bytes().all(|b|b.is_ascii_digit()){return Err(INVALID)}
    let id=format!("P{n}");
    rows(&db["items"]).iter().position(|v|text(&v["id"]).eq_ignore_ascii_case(&id)).ok_or(ABSENT)
}
pub(super) fn change(h:&Hub,op:&str,b:&V)->Result<V>{
    let binding=notify::bind(h,op,b)?;
    let _guard=WRITE.lock().map_err(|_|IO)?;
    let f=file("tasks.json")?;
    let mut db=get()?;
    let out=change::run(&mut db,op,b)?;
    let pending=notify::update(&mut db,op,&out,binding)?;
    f.save(&db)?;
    if pending{notify::wake()}
    status::count(&db);
    crate::events::publish(&h.bus,"pickle",&json!({"id":out["id"],"status":out["status"]}));
    Ok(out)
}
fn create(db:&mut V,b:&V,remote:bool)->Result<V>{
    let body=clean(text(&b["text"]),20000);
    if body.is_empty(){return Err(INVALID)}
    let mut title=clean(text(&b["title"]),120);
    if title.is_empty(){title=body.lines().next().unwrap_or("").chars().take(80).collect()}
    let who=if remote{"pickle"}else{text(&b["by"])};
    let who=if who.is_empty(){"hub".into()}else{clean(who,40)};
    let id=db["seq"].as_u64().unwrap_or(0).checked_add(1).ok_or(IO)?;
    if index(db,&id.to_string()).is_ok(){return Err(COLLISION)}
    db["seq"]=id.into();
    let mut v=json!({"id":format!("P{id}"),"text":body,"title":title,"status":"open","by":who,
        "watch":if term(&who){vec![who.as_str()]}else{vec![]},"messages":[],"createdAt":iso(),"updatedAt":iso()});
    if remote{
        v["origin"]="pickle".into();
        v["status"]=match text(&b["status"]){"doing"|"done"=>b["status"].clone(),_=>"blocked".into()};
    }else{db["fastPoll"]=json!({"idle":0})}
    db["items"].as_array_mut().ok_or(IO)?.push(v.clone());
    Ok(v)
}
