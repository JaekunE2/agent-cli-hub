use super::*;
use tokio::sync::oneshot;
use std::time::{Instant,Duration};
const TTL:Duration=Duration::from_secs(180);
mod policy;
mod counts;
mod meeting;
mod workflow;
#[cfg(test)] mod tests;
pub(crate) use workflow::workflow;
pub(crate) use meeting::meeting;
pub(super) use counts::stats;
pub(crate) use policy::{authorize,cooperate};

struct Request{row:V,reply:oneshot::Sender<bool>,end:Instant}
impl Request{fn open(&self)->bool{!self.reply.is_closed()&&Instant::now()<self.end}}
static PENDING:Mutex<Vec<Request>>=Mutex::new(Vec::new());
const FORBID:StatusCode=StatusCode::FORBIDDEN;
fn notify(h:&Hub,kind:&str,id:&str){
    crate::events::publish(&h.bus,"delegation",&json!({"type":kind,"id":id}));
}

pub(super) fn list()->Result<V>{
    let mut items=PENDING.lock().map_err(|_|IO)?;
    items.retain(Request::open);
    Ok(V::Array(items.iter().map(|r|r.row.clone()).collect()))
}
pub(super) fn resolve(b:&V)->Result<V>{
    if b.as_object().is_none_or(|o|o.len()!=2){return Err(BAD)}
    let id=text(&b["id"]);
    let allowed=b["approved"].as_bool().ok_or(BAD)?;
    let mut items=PENDING.lock().map_err(|_|IO)?;
    let i=items.iter().position(|v|v.row["id"]==id).ok_or(StatusCode::NOT_FOUND)?;
    let request=items.remove(i);
    if !request.open(){return Err(CONFLICT)}
    request.reply.send(allowed).map_err(|_|CONFLICT)?;
    Ok(json!({"ok":true}))
}

async fn ask(h:&Hub,b:&V)->Result<()>{
    let id=format!("apr-{}",crate::schedule_write::new_uuid().map_err(|_|IO)?);
    let term=binding::term_id(&b["termId"]);
    let label=if term.is_empty(){"AI Relay".to_owned()}else{format!("t:{term}")};
    let created=now();
    let end=Instant::now()+TTL;
    let row=json!({"id":id,"fromTermId":term,"fromSessionId":b["sessionId"],"fromLabel":label,
        "agent":b["agent"],"question":b["question"],"createdAt":created,
        "model":crate::redaction::clean(text(&b["model"]),&h.auth.token),
        "effort":b["effort"],"expiresAt":created+TTL.as_millis() as u64});
    let (tx,rx)=oneshot::channel();
    let mut shutdown=h.stop.subscribe();
    if *shutdown.borrow(){return Err(IO)}
    {
        let mut items=PENDING.lock().map_err(|_|IO)?;
        items.retain(Request::open);
        if items.len()>=16||!term.is_empty()&&items.iter().any(|r|r.row["fromTermId"]==term){return Err(CONFLICT)}
        items.push(Request{row,reply:tx,end});
    }
    notify(h,"approval-requested",&id);
    let approved=tokio::select!{
        _=shutdown.changed()=>false,
        answer=tokio::time::timeout_at(end.into(),rx)=>matches!(answer,Ok(Ok(true))),
    };
    PENDING.lock().map_err(|_|IO)?.retain(|r|r.row["id"]!=id);
    notify(h,"approval-resolved",&id);
    if approved{Ok(())}else{Err(FORBID)}
}
