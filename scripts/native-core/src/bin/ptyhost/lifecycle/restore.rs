use super::*;
// Recovery registers a dormant row. Only an authenticated, separately checked wake starts a CLI.
pub(super) fn register(h:&Host,id:&str,v:&V)->Reply{
    let sid=&v["sessionId"];
    if v["snapshotHost"]==h.started{return changed()}
    if id.is_empty()||id.len()>9||!id.bytes().all(|b|b.is_ascii_digit())||v["id"]!=id||
        !matches!(v["agent"].as_str(),Some("codex"|"claude"|"agy"))||
        !sid.as_str().is_some_and(|s|s.len()==36&&s.bytes().all(|b|b.is_ascii_hexdigit()||b==b'-'))||
        !v["cwd"].as_str().is_some_and(|p|std::path::Path::new(p).is_absolute()){
        return changed()
    }
    let mut meta=json!({"kind":v["agent"],"agent":v["agent"],"sessionId":sid,
        "hibernation":{"sessionId":sid},"spawnedAt":v["startedAt"],"cwd":v["cwd"]});
    crate::term::keep_fast(v,&mut meta);
    if v["skipPermissions"]==true{meta["skipPermissions"]=true.into()}
    for k in ["title","customTitle","model","effort","accountId"]{
        if let Some(field)=v[k].as_str(){meta[k]=field.into()}
    }
    let Ok(mut state)=h.state.lock()else{return changed()};
    if state.stopping||state.terms.contains_key(id)||state.terms.values().any(|t|
        t.meta["sessionId"]==*sid||t.meta["hibernation"]["sessionId"]==*sid){return changed()}
    state.generation+=1;
    let term=Term{id:id.into(),generation:state.generation,pid:0,process:None,wake_id:None,
        meta:Arc::new(meta),probe:None,input_order:Default::default(),prompt:Default::default(),cols:120,rows:32,
        started:now().max(v["startedAt"].as_u64().unwrap_or_default().saturating_add(1)),revision:0,
        write:v["lastInputAt"].as_u64().unwrap_or_default(),output_at:v["lastOutputAt"].as_u64().unwrap_or_default(),
        recent:Default::default(),chat_receipts:Default::default(),buf:Default::default(),screen:Default::default(),
        changed:tokio::sync::watch::channel(()).0,viewers:tokio::sync::watch::channel(()).0,
        exited:Some(0),hibernate:None};
    let row=term.info();
    state.terms.insert(id.into(),term);
    h.emit(&mut state,json!({"type":"spawned","term":row}));
    ok(true)
}
