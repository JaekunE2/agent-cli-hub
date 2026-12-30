use super::*;
// Check the source generation once more while holding the authoritative PTY state lock.
pub(super) fn valid(s:&State,term:&mut V)->bool{
    let Some(source)=term["meta"].as_object_mut().and_then(|m|m.remove("isolationSource"))else{return true};
    let Some(t)=source["id"].as_str().and_then(|id|s.terms.get(id))else{return false};
    t.exited.is_none()&&t.hibernate.is_none()&&t.process.is_some()&&t.started>0&&source["startedAt"]==t.started&&
        source["cwd"]==t.meta["cwd"]&&source["sessionId"]==t.meta["sessionId"]&&t.meta["agent"]==term["meta"]["agent"]&&
        t.meta["operator"]!=true&&t.meta["projectTask"].is_null()&&t.meta["workspaceFolders"].is_null()&&
        t.meta["remoteRun"].is_null()&&find::allowed(&t.id,&t.meta)
}
