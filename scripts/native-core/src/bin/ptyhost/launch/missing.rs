use super::*;
use std::sync::LazyLock;
use regex::Regex;

fn message(raw:&str,sid:&str)->bool{
    static CSI:LazyLock<Regex>=LazyLock::new(||Regex::new(r"\x1b\[[0-?]*[ -/]*[@-~]|\s+").unwrap());
    let flat=CSI.replace_all(raw,"").to_ascii_lowercase();
    let Some((_,reason))=flat.rsplit_once("error:failedtoresumesessionfrom")else{return false};
    let Some((_,thread))=reason.split_once("invalidpaginatedhistorylineagefor")else{return false};
    thread.strip_prefix(&sid.to_ascii_lowercase()).is_some_and(|v|v.starts_with(":missingsourcerollout"))
}
pub(crate) fn detected(t:&Term)->bool{
    if t.exited.is_none()||t.process.is_some()||t.write!=0||t.agent()!="codex"||
        t.meta["operator"]==true||!t.meta["projectTask"].is_null()||t.meta["appSession"]==true||
        !t.meta["hibernation"].is_null()||!t.meta["remoteRun"].is_null(){return false}
    t.meta["sessionId"].as_str().is_some_and(|id|id.len()==36&&message(&t.buf.last(8192),id))
}
pub(super) fn proof(s:&State,b:&V)->Reply{
    let Some(t)=b["id"].as_str().and_then(|id|s.terms.get(id))else{return fail()};
    if !detected(t)||b["account"]!=t.meta["accountId"].as_str().unwrap_or("default")||
        guard::allowed(&t.id,&t.meta).is_none(){return fail()}
    (200,json!({"ok":true,"id":t.id,"sessionId":t.meta["sessionId"],"startedAt":t.started}))
}

#[test]
fn codex_source_rollout_requires_exact_thread(){
    let line="\x1b[31mError: Failed to resume session from ... \r\ninvalid paginated history lineage for ab-cd: missing source rollout\x1b[0m";
    assert!(message(line,"ab-cd"));
    assert!(!message(line,"ab-c"));
    assert!(!message(&line.replace("missing","unknown"),"ab-cd"));
}
