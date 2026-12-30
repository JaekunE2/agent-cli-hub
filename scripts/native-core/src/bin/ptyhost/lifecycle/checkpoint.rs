use super::*;
// Only approved metadata leaves the host. No prompts, raw PTY output, launch args or queue bodies.
pub(super) fn snapshot(h:&Host)->Reply{
    let Ok(s)=h.state.lock()else{return changed()};
    if s.stopping{return changed()}
    let mut rows=vec![];
    let mut seq=0u64;
    let mut counts=vec![];
    for t in s.terms.values(){
        let Ok(id)=t.id.parse::<u64>()else{continue};
        if t.id.len()>9{continue}
        seq=seq.max(id);
        if t.meta["agent"]=="codex"&&t.meta["hibernation"].is_null()&&
            t.meta["sessionId"].as_str().is_some_and(|v|v.len()==36)&&counts.len()<128{
            counts.push(json!({"id":t.meta["sessionId"],"at":t.output_at.max(t.write).max(t.started)}));
        }
        if t.exited.is_some(){
            if t.meta["hibernation"]["sessionId"].is_string(){
                rows.push(json!({"id":t.id,"sessionId":t.meta["hibernation"]["sessionId"],"hibernation":true}));
            }
            continue
        }
        let m=&*t.meta;
        if t.probe.is_some()||t.hibernate.is_some()||t.prompt.pending()||
            !matches!(t.agent(),"codex"|"claude"|"agy")||!m["sessionId"].is_string()||
            !m["queuedChat"].is_null()&&!m["queuedChat"].as_array().is_some_and(Vec::is_empty)||
            ["operator","projectTask","remoteRun","appSession","projectMerge","turnActive","hasInitialPrompt",
             "restoring","research","workspaceFolders","dispatchPending","startupHandling","directBusy",
             "parentTermId","windowParent","startupBlock"].iter().any(|k|!m[*k].is_null()&&m[*k]!=false){
            continue
        }
        let row=t.display();
        if row["appReady"]==true&&row["status"]=="idle"&&row["needsInput"]!=true{
            rows.push(row)
        }
    }
    (200,json!({"ok":true,"terms":rows,"codexActivity":counts,"hostStarted":h.started,"termSeq":seq}))
}
