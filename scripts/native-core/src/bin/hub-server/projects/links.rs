use super::{*, view::pick};
pub(super) const PUBLIC_ATTEMPT:&str="taskId sessionId termId agent startedAt endedAt stage status failedLaunch exitCode apiState";
mod live;
pub(super) mod activity;
pub(crate) use live::record_terms;
pub(super) use live::overlay;

pub(super) fn hidden(v: &V) -> Option<HashSet<&str>> {
    if v.is_null() { return Some(HashSet::new()); }
    v.as_array()?.iter().map(V::as_str).collect()
}

pub(super) fn apply(row: &mut V, link: &V, hidden: &HashSet<&str>) -> Option<()> {
    let mut chats = json!({});
    let mut sub = HashSet::new();
    for (task,list) in link["subChats"].as_object().into_iter().flatten() {
        let mut headers = Vec::new();
        for c in list.as_array()? {
            if let Some(id) = c["sessionId"].as_str() {
                if hidden.contains(id) { continue; }
                sub.insert(id);
            }
            let mut header = pick(c,"id title agent sessionId");
            header["unloaded"] = json!(true);
            headers.push(header);
        }
        chats[task] = V::Array(headers);
    }
    row["subChats"] = chats;
    let mut ids = vec![];
    let mut runs = vec![];
    for v in link["ids"].as_array().into_iter().flatten() {
        let sid = v.as_str()?;
        if hidden.contains(sid) { continue; }
        ids.push(sid);
        if sub.contains(sid) { continue; }
        if let Some(task) = link["tasks"][sid].as_str() {
            let mut run = json!({"sessionId":sid,"taskId":task,"updatedAt":0,"status":"record"});
            for field in ["agent","account"] {
                if let Some(s) = link[format!("{field}s")][sid].as_str() { run[field] = json!(s); }
            }
            runs.push(run);
        }
    }
    for task in row["tasks"].as_array_mut()? {
        if task["lastSessionId"].as_str().is_some_and(|id| hidden.contains(id)) {
            task["lastSessionId"] = json!("");
        }
        if let Some(sid) = task["lastRun"]["apiChatId"].as_str() {
            if hidden.contains(sid) {
                task["lastRun"].as_object_mut()?.remove("apiChatId");
            } else if !sid.is_empty() && !runs.iter().any(|r| r["sessionId"] == sid) {
                let mut run = json!({"sessionId":sid,"taskId":task["id"],"status":"record"});
                if let Some(s) = task["lastRun"]["agent"].as_str() { run["agent"] = json!(s); }
                runs.push(run);
            }
        }
    }
    row["sessionIds"] = json!(ids);
    row["sessionRuns"] = V::Array(runs);
    row["resources"] = V::Array(link["resources"].as_array().into_iter().flatten()
        .map(|r| pick(r, "id name title type kind label url path hostId role note")).collect());
    let fields=format!("{PUBLIC_ATTEMPT} apiAttemptId model");
    row["attempts"] = V::Array(link["attempts"].as_array().into_iter().flatten()
        .filter(|a| !a["sessionId"].as_str().is_some_and(|id| hidden.contains(id)))
        .map(|a| pick(a,&fields)).collect());
    row["tokens"] = json!({"total":{"input":0,"output":0,"cacheRead":0,"cacheWrite":0,"total":0},
        "byAgent":{},"byTask":{},"byVersion":{},"rollupByTask":{},"sessions":0,"unmeasured":ids.len()});
    Some(())
}
