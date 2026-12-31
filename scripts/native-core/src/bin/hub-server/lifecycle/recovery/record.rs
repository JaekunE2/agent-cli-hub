use super::*;
pub(super) fn valid(v:&V)->bool{
    let id=text(&v["id"]);
    (1..=9).contains(&id.len())&&id.bytes().all(|b|b.is_ascii_digit())&&
        matches!(text(&v["agent"]),"codex"|"claude"|"agy")&&crate::schedule::input::uuid(text(&v["sessionId"]))&&
        v["startedAt"].as_u64().is_some_and(|n|n>0&&n<9_007_199_254_740_991)&&
        std::path::Path::new(text(&v["cwd"])).is_absolute()&&text(&v["cwd"]).len()<=8192
}
pub(super) fn current(t:&V)->Option<V>{
    let mut out=json!({});
    crate::term::keep_fast(t,&mut out);
    if t["skipPermissions"]==true{out["skipPermissions"]=true.into()}
    for key in ["id","agent","sessionId","cwd","title","customTitle","model","effort"]{
        if let Some(s)=t[key].as_str(){out[key]=s.into()}
    }
    if let Some(id)=t["account"]["id"].as_str().or(t["accountId"].as_str()){
        out["accountId"]=id.into()
    }
    for key in ["startedAt","lastOutputAt","lastInputAt"]{
        if let Some(n)=t[key].as_u64(){out[key]=n.into()}
    }
    valid(&out).then_some(out)
}
pub(super) fn old(t:&V)->Option<V>{
    let m=&t["meta"];
    let sleep=&m["hibernation"]["sessionId"];
    if !m.is_object()||t["busy"]==true||!m["queuedChat"].is_null()&&!m["queuedChat"].as_array().is_some_and(Vec::is_empty)||
        ["operator","needsInput","projectTask","projectMerge","research","remoteRun","turnActive","appSession",
        "startupHandling","workspaceFolders","dispatchPending"].iter().any(|k|!m[*k].is_null()&&m[*k]!=false){return None}
    if !sleep.is_string()&&(t["resumeOnDemand"]!=true||t["quiet"]!=true){return None}
    let mut item=m.clone();
    item["id"]=t["id"].as_u64().map_or_else(||t["id"].clone(),|id|json!(id.to_string()));
    item["sessionId"]=t["sessionId"].clone();
    if sleep.is_string()&&*sleep!=t["sessionId"]||m["sessionId"].is_string()&&m["sessionId"]!=t["sessionId"]{return None}
    item["startedAt"]=m["spawnedAt"].clone();
    item["lastOutputAt"]=t["lastOutputAt"].clone();
    if !item["agent"].is_string(){
        let file=text(&m["cmd"]).rsplit(['\\','/']).next()?.to_ascii_lowercase();
        item["agent"]=file.trim_end_matches(".exe").into();
    }
    current(&item)
}
