use serde_json::{json, Value};

fn owns_run(project: &Value, task: &str, sid: &str) -> bool {
    project["archivedAt"].as_u64().unwrap_or(0) == 0 &&
        project["sessionIds"].as_array().is_some_and(|ids| ids.iter().any(|s| s == sid)) &&
        project["tasks"].as_array().is_some_and(|tasks| tasks.iter().any(|t| {
            t["id"] == task && t["stage"] == "doing" && t["lastSessionId"] == sid &&
                t["lastRun"]["apiChatId"] == sid && t["lastRun"]["endedAt"].is_null()
        }))
}

// Local overview only. The board cache filters hidden links. Active jobs are
// matched by project, task and session without reading any chat transcript.
pub(super) fn decorate(body: &mut Value) {
    let Some(projects) = crate::projects::snapshot() else { return };
    let mut revisions = json!({});
    for p in projects.iter() {
        if let (Some(id), Some(revision)) = (p["id"].as_str(), p["revision"].as_u64()) {
            revisions[id] = json!(revision);
        }
    }
    let mut states = json!({});
    for (project, task, sid, state) in crate::structured::project_states() {
        if projects.iter().any(|p| p["id"] == project && owns_run(p, &task, &sid)) {
            states[&sid] = json!(state);
        }
    }
    body["projectRevisions"] = revisions;
    body["structuredStates"] = states;
}

#[test]
fn api_status_requires_a_live_project_link() {
    let mut p = json!({"sessionIds":["a","b"],"tasks":[
        {"id":"card","stage":"doing","lastSessionId":"a","lastRun":{"apiChatId":"a"}}
    ]});
    assert!(owns_run(&p, "card", "a"));
    assert!(!owns_run(&p, "other", "a"));
    assert!(!owns_run(&p, "card", "b"));
    p["archivedAt"] = json!(5);
    assert!(!owns_run(&p, "card", "a"));
    p["archivedAt"] = Value::Null;
    p["tasks"][0]["lastRun"]["endedAt"] = json!(4);
    assert!(!owns_run(&p, "card", "a"));
    p["tasks"][0]["lastRun"]["endedAt"] = Value::Null;
    p["sessionIds"] = json!([]);
    assert!(!owns_run(&p, "card", "a"));
}
