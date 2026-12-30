use super::*;
use tokio::runtime::Handle;
mod grant;
pub(super) mod approval;
mod operate;
mod request;
mod launch;
mod local;
pub(super) mod handoff;
mod page;
pub(super) use local::{admin,info};
const DB:&str="sessions.json";
const MAX_BODY:usize=12000;
fn db()->Result<V>{
    let mut d=data(DB)?;
    for k in ["reqs","grants"]{
        if d.get(k).is_none(){d[k]=json!([])}
        if !d[k].is_array(){return Err(IO)}
    }
    Ok(d)
}
fn update(h:&Hub,f:impl FnOnce(&mut V)->Result<V>)->Result<V>{
    let _guard=WRITE.lock().map_err(|_|IO)?;
    let path=file(DB)?;
    let mut d=db()?;
    let out=f(&mut d)?;
    path.save(&d)?;
    status::requests(0,&d);
    crate::events::publish(&h.bus,"pickle",&json!({"type":"sessions"}));
    Ok(out)
}
pub(in crate::remote::access) fn live(h:&Hub)->Result<Vec<V>>{
    let (list,_)=Handle::current().block_on(h.host.display(&h.auth.token)).map_err(|_|IO)?;
    Ok(list.into_iter().filter(|t|t["operator"]!=true&&t["exited"].is_null()&&
        t["startedAt"].as_u64().is_some_and(|n|n>0)&&t["pid"].as_u64().is_some_and(|n|n>0)&&
        matches!(text(&t["agent"]),"codex"|"claude"|"agy"|"cursor")).collect())
}
fn mode()->Result<V>{
    let cfg=settings::load()?;
    if cfg["sessions"]=="off"{return Err(DENY)}
    Ok(cfg)
}
pub(in crate::remote::access) fn label(t:&V)->String{
    let id=t["id"].as_u64().map_or_else(||text(&t["id"]).to_string(),|v|v.to_string());
    format!("t:{id}")
}
pub(super) fn run(h:&Hub,name:&str,b:&V)->Result<V>{
    mode()?;
    match name{
        "list_sessions"=>grant::list(h),
        "open_session"=>request::create(h,b),
        "read_session"|"send_session"|"stop_session"|"close_session"=>operate::send(h,name,b),
        _=>Err(ABSENT)
    }
}
pub(super) use page::route;
