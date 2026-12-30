use super::*;
use tokio::sync::oneshot;
mod policy;
mod counts;
mod meeting;
mod workflow;
pub(crate) use workflow::workflow;
pub(crate) use meeting::meeting;
pub(super) use counts::stats;
pub(crate) use policy::{authorize,cooperate};

struct Request{row:V,reply:oneshot::Sender<bool>}
static PENDING:Mutex<Vec<Request>>=Mutex::new(Vec::new());
const FORBID:StatusCode=StatusCode::FORBIDDEN;
fn notify(h:&Hub,kind:&str,id:&str){
    crate::events::publish(&h.bus,"delegation",&json!({"type":kind,"id":id}));
}

pub(super) fn list()->Result<V>{
    let mut items=PENDING.lock().map_err(|_|IO)?;
    items.retain(|v|!v.reply.is_closed());
    Ok(V::Array(items.iter().map(|r|r.row.clone()).collect()))
}
pub(super) fn resolve(b:&V)->Result<V>{
    let id=text(&b["id"]);
    let allowed=b["approved"].as_bool().ok_or(BAD)?;
    let mut items=PENDING.lock().map_err(|_|IO)?;
    let i=items.iter().position(|v|v.row["id"]==id).ok_or(StatusCode::NOT_FOUND)?;
    items.remove(i).reply.send(allowed).map_err(|_|CONFLICT)?;
    Ok(json!({"ok":true}))
}

async fn ask(h:&Hub,b:&V)->Result<()>{
    let id=format!("apr-{}",crate::schedule_write::new_uuid().map_err(|_|IO)?);
    let term=binding::term_id(&b["termId"]);
    let label=if term.is_empty(){"AI Relay".to_owned()}else{format!("t:{term}")};
    let row=json!({"id":id,"fromTermId":term,"fromSessionId":b["sessionId"],"fromLabel":label,
        "agent":b["agent"],"question":b["question"],"createdAt":now()});
    let (tx,rx)=oneshot::channel();
    let mut shutdown=h.stop.subscribe();
    if *shutdown.borrow(){return Err(IO)}
    {
        let mut items=PENDING.lock().map_err(|_|IO)?;
        items.retain(|v|!v.reply.is_closed());
        if items.len()>=16||!term.is_empty()&&items.iter().any(|r|r.row["fromTermId"]==term){return Err(CONFLICT)}
        items.push(Request{row,reply:tx});
    }
    notify(h,"approval-requested",&id);
    let approved=tokio::select!{
        _=shutdown.changed()=>false,
        answer=tokio::time::timeout(std::time::Duration::from_secs(180),rx)=>matches!(answer,Ok(Ok(true))),
    };
    PENDING.lock().map_err(|_|IO)?.retain(|r|r.row["id"]!=id);
    notify(h,"approval-resolved",&id);
    if approved{Ok(())}else{Err(FORBID)}
}
