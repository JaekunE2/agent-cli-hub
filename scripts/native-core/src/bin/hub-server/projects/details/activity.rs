use super::*;
use std::collections::HashSet;
mod result;
use crate::projects::edit::run::changes;
pub(super) use result::load as result;

pub(super) fn session<'a>(t:&'a V,link:&V,hidden:&HashSet<&str>)->Option<&'a str>{
    let id=t["lastSessionId"].as_str()?;
    (!id.is_empty()&&!hidden.contains(id)&&link["tasks"][id]==t["id"]&&
        rows(&link["ids"]).contains(&t["lastSessionId"])).then_some(id)
}
pub(super) fn messages(id:&str)->V{
    let q=Params::from([("id".into(),id.into()),("limit".into(),"40".into())]);
    let Some(mut v)=crate::history::transcript::read(&q,true)else{return V::Null};
    v["messages"].take()
}
fn excerpt(t:&V,m:&V)->V{
    let raw=text(&m["text"]).trim();
    json!({"requestId":changes::identify(t,m),"role":m["role"],"text":raw.chars().take(1600).collect::<String>(),"truncated":raw.chars().count()>1600})
}
pub(super) fn live<'a>(p:&V,t:&V,terms:&'a [V])->&'a V{
    let run=&t["lastRun"];
    terms.iter().find(|v|v["projectTask"]["projectId"]==p["id"]&&v["projectTask"]["taskId"]==t["id"]
        &&v["id"]==run["termId"]&&v["startedAt"]==run["startedAt"]&&run["runId"].is_string()
        &&v["projectTask"]["runId"]==run["runId"]&&v["exited"].is_null()).unwrap_or(&V::Null)
}
pub(super) fn reply(p:&V,t:&V,terms:&[V],hidden:&HashSet<&str>,link:&V,q:&Params)->V{
    let run=&t["lastRun"];
    let term=live(p,t,terms);
    let sid=session(t,link,hidden);
    let active=term.is_object()&&sid.is_some_and(|id|term["sessionId"]==id)&&
        t["stage"]=="doing"&&t["reviewPaused"]!=true&&run["endedAt"].is_null()&&
        !["pausedAt","archivedAt"].iter().any(|k|p[*k].as_u64().unwrap_or(0)>0)&&
        (!t["writePaths"].as_array().is_some_and(Vec::is_empty)||term["projectTask"]["readOnly"]==true);
    let mut out=json!({"projectId":p["id"],"taskId":t["id"],"termId":term["id"],"sessionId":sid,
        "agent":term["agent"],"status":term["status"],"canSend":active,"canDefer":active,"receipts":[]});
    out["trackChanges"]=json!(active&&changes::eligible(p,t,term));
    if q.contains_key("requestId"){return json!({"state":"unavailable"})}
    if let Some(at)=term.get("startedAt"){out["startedAt"]=at.clone()}
    let history=sid.map(messages).unwrap_or_default();
    let tail=|n,answers:bool|rows(&history).iter().rev().filter(|m|m["role"]=="assistant"||!answers&&m["role"]=="user")
        .take(n).map(|m|excerpt(t,m)).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>();
    out["messages"]=V::Array(tail(4,false));
    out["answers"]=V::Array(tail(20,true));
    out
}
