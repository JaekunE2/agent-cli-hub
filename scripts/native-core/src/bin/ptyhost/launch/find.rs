use super::*;
#[path="../../hub-server/history/smart/owner.rs"] mod owner;
// Only inert PTY remnants can be shadowed. A live handle or uncertain PID stays protected.
pub(crate) fn shadow(t:&Term,s:&State)->bool{
    if t.pid!=0||t.process.is_some()||t.hibernate.is_some()||t.meta["agent"]!="codex"||
        !t.meta["queuedChat"].is_null()&&!t.meta["queuedChat"].as_array().is_some_and(Vec::is_empty){return false}
    let peers=s.terms.values().filter(|p|p.pid>0&&p.exited.is_none()&&p.meta["agent"]=="codex"&&
        p.meta["sessionId"]==t.meta["sessionId"]).take(2).collect::<Vec<_>>();
    if peers.len()!=1||peers[0].process.is_none()||peers[0].hibernate.is_some(){return false}
    owner::shadow(&t.display(),&[peers[0].display()],crate::state::now() as i64)
}
pub(super) fn replay(s:&State,stamp:&V,prior:&V)->Reply{
    if !stamp.is_string(){return fail()}
    let t=if let Some(id)=prior["id"].as_str(){
        let Some(t)=s.terms.get(id)else{return fail()};
        if prior["startedAt"]!=t.started||prior["existing"]!=true&&t.meta["launchStamp"]!=*stamp{return fail()}
        t
    }else{
        let Some(t)=s.terms.values().find(|t|t.meta["launchStamp"]==*stamp)else{return missing()};
        t
    };
    show(t,true)
}
pub(super) fn active(s:&State,sid:&V,agent:&V,account:&V)->Option<Reply>{
    sid.as_str().filter(|v|!v.is_empty())?;
    let mut found=s.terms.values().filter(|t|(t.meta["sessionId"]==*sid||t.meta["hibernation"]["sessionId"]==*sid)&&
        (t.exited.is_none()||t.hibernate.is_some()||t.meta["hibernation"].is_object())&&!shadow(t,s));
    let t=found.next()?;
    let wrong=account.as_str().is_some_and(|a|!a.is_empty()&&
        t.meta["accountId"].as_str().or(t.meta["account"]["id"].as_str()).unwrap_or("default")!=a);
    if t.meta["agent"]!=*agent||wrong||found.next().is_some(){return Some(fail())}
    Some(show(t,true))
}
pub(crate) fn allowed(id:&str,meta:&V)->bool{
    let Some(state)=guard::allowed(id,meta)else{return false};
    let Some(sid)=meta["sessionId"].as_str()else{return true};
    let Some(agent)=meta["agent"].as_str()else{return false};
    // Do not silently discard a saved secondary workspace on a plain CLI resume.
    let key=format!("session:{agent}:{sid}");
    let applied=&meta["workspaceFolders"];
    let Some(saved)=state["sessionFolders"].get(&key)else{
        return applied.is_null()||applied["previous"].is_null()
    };
    applied["nativeKey"]==key&&applied["row"]["primary"]["path"]==meta["cwd"]&&
        (applied["row"]==*saved||applied["pending"]==true&&saved["revision"].is_u64()&&
            saved["revision"]==applied["previous"])
}
