use super::*;
use crate::state::now;
#[path="../../../bind_proof.rs"] mod fingerprint;
mod apply;
pub(crate) use apply::{apply,smart};

pub(crate) fn capture(t:&mut Term,b:&V){
    if t.probe.is_some()||!t.meta["pendingSmart"].is_boolean()||!t.meta["sessionId"].is_null()
        ||b["submit"]!=true||b["interactiveReply"]==true{return}
    let Some(raw)=b["text"].as_str().filter(|v|!v.trim().is_empty())else{return};
    let goal=if t.meta["agent"]=="codex"{raw.trim_start().strip_prefix("/goal ").map(str::trim)}else{None};
    let hash=if let Some(objective)=goal{
        if matches!(objective,""|"clear"|"pause"|"resume"|"status"){return}
        fingerprint::proof(objective,"")
    }else{
        if raw.trim_start().starts_with('/')||b["nativeSlash"]==true{return}
        fingerprint::proof(raw,b["_suffix"].as_str().unwrap_or(""))
    };
    t.probe=Some(json!({"id":t.id,"startedAt":t.started,"at":now(),"hash":hash,"goal":goal.is_some(),
        "agent":t.meta["agent"],"pid":t.pid,"generation":t.generation,
        "cwd":t.meta["cwd"],"spawned":t.meta["spawnedAt"],"account":t.meta["accountId"],"projectTask":t.meta["projectTask"]}));
}

pub(crate) fn app(t:&mut Term,data:&str){
    if t.probe.is_some()||!t.meta["pendingSmart"].is_boolean(){return}
    let Some(text)=data.strip_prefix("\x1b[200~").and_then(|s|s.strip_suffix("\x1b[201~\r"))else{return};
    if !text.contains('\x1b'){capture(t,&json!({"text":text,"submit":true}))}
}
pub(crate) fn publish(t:&mut Term,version:&mut u64){
    if let Some(p)=t.probe.as_mut().filter(|v|v["revision"].is_null()){
        *version+=1;
        p["revision"]=json!(*version)
    }
}

// Only the authenticated local Hub receives probes. Reconnects replay outstanding ones.
pub(crate) fn pending(h:&Host,seen:&mut u64)->Vec<String>{
    let Ok(s)=h.state.lock()else{return vec![]};
    if *seen==s.probes{return vec![]}
    let rows=s.terms.values().filter(|t|t.exited.is_none()&&t.meta["sessionId"].is_null())
        .filter_map(|t|t.probe.as_ref()).filter(|v|v["revision"].as_u64().is_some_and(|n|n>*seen))
        .map(|v|format!("bind {v}")).collect();
    *seen=s.probes;
    rows
}
