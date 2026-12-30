use napi_derive::napi;
use std::collections::{HashMap, HashSet};

fn identifier(id: &str) -> bool {
    !id.is_empty()
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"_:.-".contains(&c))
}

#[napi]
pub fn wake_target(agent: String, session: String, project: String, pinned: String) -> bool {
    matches!(agent.as_str(), "codex" | "claude" | "agy")
        && identifier(&session)
        && identifier(&project)
        && (pinned.is_empty() || pinned == session)
}

#[napi]
pub fn confirmed_failure(
    status: String,
    verified: bool,
    app: bool,
    reason: String,
    nonzero: bool,
) -> bool {
    status == "failed"
        && !verified
        && (matches!(
            reason.as_str(),
            "TARGET_MISSING" | "ACCOUNT_UNAVAILABLE" | "CAPABILITY_UNSUPPORTED"
        ) || (app && reason == "APP_FAILED" && nonzero))
}

// Edges contain only active session IDs. No message bodies or credentials cross this boundary.
#[napi]
pub fn agent_cycle(start: String, target: String, edges: Vec<Vec<String>>) -> bool {
    let mut graph: HashMap<&str, Vec<&str>> = HashMap::new();
    for edge in &edges {
        if let [from, to] = edge.as_slice() {
            graph.entry(from).or_default().push(to);
        }
    }
    let mut pending = vec![start.as_str()];
    let mut seen = HashSet::new();
    while let Some(id) = pending.pop() {
        if id.is_empty() || !seen.insert(id) {
            continue;
        }
        if id == target {
            return true;
        }
        if let Some(next) = graph.get(id) {
            pending.extend(next);
        }
    }
    false
}
