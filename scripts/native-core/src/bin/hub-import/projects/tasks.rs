use super::*;
use fields::{agent, optional, text, trim};

fn checks(value: &V) -> Result<V> {
    let list = value.as_array().filter(|a| (1..=12).contains(&a.len())).ok_or(Invalid)?;
    let mut out = Vec::new();
    for v in list {
        let s = trim(v.as_str().ok_or(Invalid)?);
        if s.is_empty() || s.encode_utf16().count() > 240 || s.contains(['\r','\n']) || out.contains(&s) {
            return Err(Invalid);
        }
        out.push(s);
    }
    Ok(json!(out))
}

fn after(v: &V, limit: usize) -> Result<Vec<&str>> {
    if v.is_null() { return Ok(vec![]); }
    let mut ids = Vec::new();
    for dep in v.as_array().filter(|a| a.len() <= limit).ok_or(Invalid)? {
        let id = text(dep, 80, true)?;
        if !ids.contains(&id) { ids.push(id); }
    }
    Ok(ids)
}

pub(super) fn clean(value: &V, versions: &[V]) -> Result<Vec<V>> {
    let tasks = value.as_array().filter(|a| a.len() <= 200).ok_or(Invalid)?;
    let mut index = HashMap::new();
    let mut rows = Vec::new();
    for t in tasks {
        let id = text(&t["id"], 80, true)?;
        if index.insert(id, rows.len()).is_some() { return Err(Invalid); }
        let title = trim(text(&t["title"], 240, true)?);
        let detail = optional(&t["detail"], 6000)?;
        let kind = kind::infer(t, title, detail)?;
        let agent = agent(t, "")?;
        let parent = optional(&t["parentId"], 80)?;
        let version = if fields::truthy(&t["version"]) {
            let number = text(&t["version"], 29, true)?;
            if !versions.iter().any(|v| v["number"] == number) { return Err(Invalid); }
            number
        } else { "" };
        let after = after(&t["after"], tasks.len())?;
        let stage = if t["stage"] == "done" { "done" } else { "planned" };
        let mut row = json!({
            "id":id, "title":title, "detail":detail, "stage":stage, "kind":kind, "role":"",
            "agent":agent, "account":null, "model":"", "effort":"", "parentId":parent,
            "version":version, "autoExclude":false, "reviewStatus":"", "mergeCommit":"",
            "mergeApprovalNote":"", "reviewPaused":false, "reviewNote":"", "lastOutput":"",
            "lastSessionId":"", "worktreePath":"", "retryCount":0, "termId":"", "after":after
        });
        if let Some(v) = t.get("checks") { row["checks"] = checks(v)?; }
        if let Some(v) = t.get("writePaths") { row["writePaths"] = paths::clean(v)?; }
        rows.push(row);
    }
    graph::apply(&mut rows, &index)?;
    Ok(rows)
}
