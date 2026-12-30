use serde_json::Value as V;
pub fn matches(t:&V,target:&V)->bool{
    let m=&t["meta"];
    let account=m["accountId"].as_str().or_else(||m["account"]["id"].as_str()).unwrap_or("default");
    t["exited"].is_null()&&t["pid"].as_u64().is_some_and(|n|n>0)&&
    m["operator"]!=true&&m["remoteRun"].is_null()&&m["hibernation"].is_null()&&
    matches!(m["agent"].as_str(),Some("codex"|"claude"|"agy"))&&m["agent"]==target["cli"]&&
    !m["sessionId"].as_str().unwrap_or("").is_empty()&&
    (!target["sessionId"].is_null()||!target["termId"].is_null())&&
    (target["sessionId"].is_null()||m["sessionId"]==target["sessionId"])&&
    (target["termId"].is_null()||t["id"]==target["termId"])&&
    (target["termStartedAt"].is_null()||t["startedAt"]==target["termStartedAt"])&&
    (target["termPid"].is_null()||t["pid"]==target["termPid"])&&
    target["accountId"]==account&&["cwd","model","effort"].iter().all(|k|target[*k].is_null()||target[*k]==m[*k])
}
pub fn idle(t:&V)->bool{
    let m=&t["meta"];
    let last=t["lastInputAt"].as_u64().unwrap_or(0).max(m["lastInputAt"].as_u64().unwrap_or(0));
    let ended=m["turnEndedAt"].as_u64().unwrap_or(0);
    m["needsInput"]!=true&&m["startupBlock"].is_null()&&
        (m["queuedChat"].is_null()||m["queuedChat"].as_array().is_some_and(Vec::is_empty))&&
        (m["status"]=="idle"&&last==0||ended>last&&(m["status"]=="idle"||m["status"].is_null()))
}
pub fn prompt(s:&str)->bool{
    !s.trim().is_empty()&&s.encode_utf16().count()<=16000&&
        !s.chars().any(|c|c.is_control()&&!matches!(c,'\n'|'\t'))
}
