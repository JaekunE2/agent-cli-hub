use super::*;
// Remove only inert duplicate bookkeeping, never a PTY, its input queue or output.
pub(super) fn clean(h:&Host)->Reply{
    let Ok(mut s)=h.state.lock()else{return changed()};
    if s.stopping{return changed()}
    let mut removed=vec![];
    for t in s.terms.values(){
        if t.pid!=0||t.process.is_some()||!t.chat_receipts.is_empty()||t.probe.is_some()||
            t.buf.end!=0||t.write!=0||t.prompt.pending()||t.viewers.receiver_count()>0||
            t.meta["workspaceFolders"].is_object()||t.meta["operator"]==true||
            t.meta["turnActive"]==true||t.meta["dispatchPending"]==true||t.meta["needsInput"]==true||
            !t.meta["queuedChatReceipts"].is_null()||!crate::launch::find::shadow(t,&s){continue}
        let id=&t.meta["sessionId"];
        let Some(owner)=s.terms.values().find(|p|p.exited.is_none()&&p.pid>0&&p.meta["agent"]=="codex"&&p.meta["sessionId"]==*id)
            else{continue};
        removed.push(json!({"id":t.id,"sessionId":id,"kept":owner.id}));
    }
    for r in &removed{
        let Some(id)=r["id"].as_str()else{continue};
        if s.terms.get(id).is_some_and(|t|t.process.is_none()&&t.pid==0){
            s.terms.remove(id);
            h.emit(&mut s,json!({"type":"forgot","id":id}));
        }
    }
    (200,json!({"ok":true,"removed":removed}))
}
