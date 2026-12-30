use super::*;
use std::sync::Arc;
fn valid(t:&Term,b:&V)->bool{
    t.started==b["startedAt"]&&t.exited.is_none()&&t.process.is_some()&&t.hibernate.is_none()
        &&matches!(t.meta["agent"].as_str(),Some("codex"|"agy"))&&t.meta["sessionId"].is_null()&&t.meta["pendingSmart"].is_boolean()
        &&t.meta["operator"]!=true&&t.meta["projectTask"]==b["probe"]["projectTask"]&&t.meta["hibernation"].is_null()
}
pub(crate) fn smart(s:&mut State,b:&V)->Reply{
    let Some(t)=s.terms.get_mut(b["id"].as_str().unwrap_or("")).filter(|t|valid(t,b)&&t.meta["projectTask"].is_null())else{return fail()};
    if b["enabled"].is_boolean(){Arc::make_mut(&mut t.meta)["pendingSmart"]=b["enabled"].clone()}
    (200,json!({"ok":true,"enabled":t.meta["pendingSmart"]}))
}
pub(crate) fn apply(s:&mut State,b:&V)->Reply{
    let id=b["id"].as_str().unwrap_or("");
    let Some(t)=s.terms.get(id).filter(|t|valid(t,b))else{return fail()};
    let Some(v)=&t.probe else{return fail()};
    let sid=&b["sessionId"];
    if v["agent"]!=t.meta["agent"]||v["pid"]!=t.pid||v["generation"]!=t.generation{return fail()}
    if !sid.is_string()||v!=&b["probe"]||t.meta["cwd"]!=v["cwd"]||t.meta["accountId"]!=v["account"]{return fail()}
    if s.terms.values().any(|p|p.id!=id&&(
        p.meta["sessionId"]==*sid||p.meta["hibernation"]["sessionId"]==*sid||
        p.probe.as_ref().is_some_and(|r|r["hash"]==v["hash"]&&r["account"]==v["account"]&&r["goal"]==v["goal"]&&
            r["at"].as_u64().unwrap_or_default().abs_diff(v["at"].as_u64().unwrap_or_default())<=61000&&
            r["cwd"].as_str().map(str::to_lowercase)==v["cwd"].as_str().map(str::to_lowercase)))){return fail()}
    let mut next=(*t.meta).clone();
    let agent=next["agent"].clone();
    next["sessionId"]=sid.clone();
    if !find::allowed(id,&next){return fail()}
    for key in ["queuedChat","queuedChatReceipts"]{
        if let Some(items)=next.get_mut(key).and_then(V::as_array_mut){
            for row in items.iter_mut().filter(|r|r["startedAt"]==t.started&&r["sessionId"].is_null()
                &&(key=="queuedChatReceipts"||r["nativeChat"]==true&&r["agent"]==agent)){
                row["sessionId"]=sid.clone()
            }
        }
    }
    let enabled=next.as_object_mut().unwrap().remove("pendingSmart");
    let t=s.terms.get_mut(id).unwrap();
    t.meta=Arc::new(next);
    t.probe=None;
    t.changed.send_replace(());
    (200,json!({"ok":true,"enabled":enabled}))
}
