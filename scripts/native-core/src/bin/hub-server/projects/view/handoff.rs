use super::*;

// Legacy cards can include prompts and terminal identifiers. Only local board
// badges and the timeline fallback need the ordered phase and timestamp.
pub(super) fn apply(task: &mut V, old: &V) {
    if old["handoff"].get("runId").is_some_and(|id|id!=&old["lastRun"]["runId"]) { return }
    let Some(rows) = old["handoff"]["history"].as_array() else { return };
    let phases = ["waiting", "delivered", "confirmed", "received"];
    let mut history = Vec::new();
    let (mut next, mut last) = (0, 0);
    for row in rows {
        let Some(phase) = row["phase"].as_str() else { continue };
        let Some(step) = phases[next..].iter().position(|p| *p == phase) else { continue };
        let Some(at @ 1..=8_640_000_000_000_000) = row["at"].as_u64() else { continue };
        if at < last { continue }
        history.push(json!({"phase":phase,"at":at}));
        last = at;
        next += step + 1;
        if next == phases.len() { break }
    }
    if !history.is_empty() && old["lastRun"]["startedAt"].as_u64().unwrap_or(0) <= last {
        task["handoff"] = json!({"history":history});
    }
}

#[test]
fn legacy_handoff_keeps_only_forward_steps_on_the_local_board() {
    let old = json!({"handoff":{"termId":"private","history":[
        {"phase":"waiting","at":7,"text":"private"},
        {"phase":"delivered","at":6},{"phase":"delivered","at":7},
        {"phase":"waiting","at":8},{"phase":"confirmed","at":8},
        {"phase":"private","at":9},{"phase":"received","at":10,"agent":"private"}
    ]}});
    let mut task = json!({});
    apply(&mut task, &old);
    assert_eq!(task, json!({"handoff":{"history":[
        {"phase":"waiting","at":7},{"phase":"delivered","at":7},
        {"phase":"confirmed","at":8},{"phase":"received","at":10}
    ]}}));
    let p = json!({"tasks":[task]});
    for view in [summary(&p), remote::project(&p, false), remote::project(&p, true)] {
        assert!(view["tasks"][0].get("handoff").is_none());
    }
}

#[test]
fn legacy_handoff_rejects_invalid_rows_and_previous_attempts() {
    for old in [
        json!({"handoff":{"history":"private"}}),
        json!({"lastRun":{"runId":"new"},"handoff":{"runId":"old","history":[{"phase":"received","at":8}]}}),
        json!({"handoff":{"history":[null,0,{"phase":"waiting","at":0},
            {"phase":"waiting","at":-1},{"phase":"received","at":"8"},
            {"phase":"delivered","at":8_640_000_000_000_001u64},{"phase":{"at":7}}]}}),
        json!({"lastRun":{"startedAt":9},"handoff":{"history":[{"phase":"received","at":8}]}})
    ] {
        let mut task = json!({});
        apply(&mut task, &old);
        assert_eq!(task, json!({}));
    }
}
