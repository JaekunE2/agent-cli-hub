use super::*;
use std::sync::atomic::{AtomicUsize,Ordering};
mod record;
mod github;
pub(super) use github::start;
mod dispatch;
mod inbox;
pub(super) use inbox::read;
static WRITE:Mutex<()>=Mutex::new(());
static OPEN:AtomicUsize=AtomicUsize::new(0);
static DOING:AtomicUsize=AtomicUsize::new(0);
const DB:&str="data/plugins/requests/requests.json";
const TYPES:[&str;4]=["bug","connection","feature","other"];
const STATES:[&str;5]=["open","doing","done","blocked","dropped"];

pub(super) fn routes()->Router<Hub>{
    Router::new().route("/api/plugins/requests",get(inbox::list))
        .route("/api/plugins/requests/{op}/{id}",get(inbox::one))
        .route("/api/plugins/requests/{op}",post(inbox::edit))
}
pub(super) fn load()->Result<(File,V)>{
    let file=File::open(DB)?;
    let db=file.read()?.unwrap_or(json!({"seq":0,"items":[]}));
    if !db["items"].is_array()||!db["seq"].is_null()&&!db["seq"].is_u64()||
        rows(&db["items"]).iter().any(|item|!item.is_object()||!item["id"].is_string()){
        return Err(IO)
    }
    Ok((file,db))
}
pub(super) fn count(db:&V){
    let n=|status:&str|rows(&db["items"]).iter().filter(|it|it["status"]==status).count();
    OPEN.store(n("open"),Ordering::Relaxed);
    DOING.store(n("doing"),Ordering::Relaxed);
}
pub(super) fn status()->V{
    json!({"open":OPEN.load(Ordering::Relaxed),"doing":DOING.load(Ordering::Relaxed)})
}
fn config()->Result<V>{
    let cfg=super::config()?;
    let settings=&cfg["requests"];
    if settings==false{return Err(UNKNOWN)}
    Ok(settings.clone())
}
fn limit(cfg:&V)->usize{
    cfg["maxText"].as_u64().filter(|n|*n>0).unwrap_or(20000).min(100000) as usize
}
fn save(h:&Hub,f:&File,db:&V)->Result<()>{
    f.save(db)?;
    count(db);
    crate::events::publish(&h.bus,"requests",&status());
    Ok(())
}
fn locate(db:&V,id:&str)->Result<usize>{
    let name=id.trim().to_ascii_uppercase();
    let number=name.strip_prefix('R').unwrap_or(&name);
    if number.is_empty()||!number.bytes().all(|c|c.is_ascii_digit()){return Err(BAD)}
    let key=format!("R{number}");
    rows(&db["items"]).iter().position(|it|it["id"]==key).ok_or(UNKNOWN)
}
