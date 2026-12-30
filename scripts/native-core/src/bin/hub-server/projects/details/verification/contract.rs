#![allow(dead_code)]

use serde::{Deserialize, Serialize};
use serde_json::{Value as V, json};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

/// Evidence tier separating prepared claims, observed outputs, and verified checks (OMH-01 V1).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum EvidenceTier {
    Prepared,
    Observed,
    Verified,
}

impl EvidenceTier {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Prepared => "prepared",
            Self::Observed => "observed",
            Self::Verified => "verified",
        }
    }

    pub(crate) fn is_verified(self) -> bool {
        matches!(self, Self::Verified)
    }
}

/// Classification distinguishing regressions introduced by the change from pre-existing failures (OMH-01 V2).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum FailureOrigin {
    Introduced,
    PreExisting,
}

impl FailureOrigin {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Introduced => "introduced",
            Self::PreExisting => "pre_existing",
        }
    }
}

fn normalize_rel_path(raw: &str) -> String {
    let mut s = raw.trim().replace('\\', "/");
    while let Some(stripped) = s.strip_prefix("./") {
        s = stripped.to_owned();
    }
    s
}

/// Deterministic SHA-256 fingerprint over sorted `(path, hash)` entries (OMH-01 V2).
pub(crate) fn working_tree_fingerprint(entries: &[(&str, &str)]) -> String {
    let mut sorted: Vec<(String, &str)> = entries
        .iter()
        .map(|(path, digest)| (normalize_rel_path(path), *digest))
        .collect();
    sorted.sort();
    let mut hasher = Sha256::new();
    for (path, digest) in sorted {
        hasher.update((path.len() as u64).to_le_bytes());
        hasher.update(path.as_bytes());
        hasher.update(b"\0");
        hasher.update((digest.len() as u64).to_le_bytes());
        hasher.update(digest.as_bytes());
        hasher.update(b"\n");
    }
    crate::hex(&hasher.finalize())
}

fn contains_positive_verified(lower: &str) -> bool {
    let needle = "verified";
    for (idx, _) in lower.match_indices(needle) {
        let before = &lower[..idx];
        if before
            .chars()
            .next_back()
            .is_some_and(|c| c.is_ascii_alphanumeric() || c == '_')
        {
            continue;
        }
        let after = &lower[idx + needle.len()..];
        if after
            .chars()
            .next()
            .is_some_and(|c| c.is_ascii_alphanumeric() || c == '_')
        {
            continue;
        }
        let trimmed = before.trim_end();
        let negated = trimmed.ends_with("not")
            && trimmed[..trimmed.len() - 3]
                .chars()
                .next_back()
                .is_none_or(|c| !c.is_ascii_alphanumeric() && c != '_');
        if !negated {
            return true;
        }
    }
    false
}

/// Flags unverified completion claims when `verified == false` (OMH-01 V3).
pub(crate) fn lint_false_completion(reply: &str, verified: bool) -> Vec<&'static str> {
    if verified {
        return Vec::new();
    }
    let lower = reply.to_ascii_lowercase();
    let mut flags = Vec::new();
    for needle in ["완료했습니다", "모두 통과", "all tests pass", "tests passed"] {
        if lower.contains(needle) {
            flags.push(needle);
        }
    }
    if contains_positive_verified(&lower) {
        flags.push("verified");
    }
    flags
}

/// Scans handoff paths against built-in and caller-supplied sensitive patterns (OMH-02 V4).
pub(crate) fn handoff_risk_scan(paths: &[&str], sensitive_patterns: &[&str]) -> V {
    const DEFAULT_PATTERNS: &[&str] = &[
        ".env",
        ".token",
        "id_rsa",
        "id_ed25519",
        ".pem",
        ".key",
        ".p12",
        ".pfx",
        ".ssh/",
        ".aws/",
        ".gnupg/",
        ".npmrc",
        ".git-credentials",
        "credentials.json",
        "auth.json",
        "chbook-relay.json",
        "secret",
    ];
    let extra: Vec<String> = sensitive_patterns
        .iter()
        .map(|p| p.trim().to_ascii_lowercase())
        .filter(|p| !p.is_empty())
        .collect();
    let mut risky = Vec::new();
    for raw in paths {
        let norm = normalize_rel_path(raw);
        let lower = norm.to_ascii_lowercase();
        let mut reasons = Vec::new();
        if norm.split('/').any(|seg| seg == "..") {
            reasons.push("path_traversal".to_owned());
        }
        for pat in DEFAULT_PATTERNS {
            if lower.contains(pat) {
                reasons.push(format!("default:{pat}"));
            }
        }
        for pat in &extra {
            if lower.contains(pat.as_str()) {
                reasons.push(format!("pattern:{pat}"));
            }
        }
        if !reasons.is_empty() {
            risky.push(json!({
                "path": norm,
                "reasons": reasons,
            }));
        }
    }
    json!({
        "safe": risky.is_empty(),
        "checkedCount": paths.len(),
        "riskyCount": risky.len(),
        "risky": risky,
    })
}

/// Standard visual QA report payload for web verification (OMH-02 V6).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WebVisualQaReport {
    pub(crate) viewport: String,
    pub(crate) overflow: bool,
    pub(crate) console_errors: usize,
    pub(crate) page_errors: usize,
    pub(crate) status: String,
}

impl WebVisualQaReport {
    pub(crate) fn evaluate(
        viewport: impl Into<String>,
        overflow: bool,
        console_errors: usize,
        page_errors: usize,
    ) -> Self {
        let pass = !overflow && console_errors == 0 && page_errors == 0;
        Self {
            viewport: viewport.into(),
            overflow,
            console_errors,
            page_errors,
            status: if pass { "pass" } else { "fail" }.to_owned(),
        }
    }

    pub(crate) fn is_pass(&self) -> bool {
        self.status == "pass"
    }
}

/// Gate enforcing read-only review separation and blocker clearance (OMH-02 K3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReadOnlyReviewGate {
    pub(crate) read_only: bool,
    pub(crate) allow_write: bool,
    pub(crate) approved: bool,
    pub(crate) blockers: Vec<String>,
}

impl ReadOnlyReviewGate {
    pub(crate) fn new(read_only: bool) -> Self {
        Self {
            read_only,
            allow_write: !read_only,
            approved: false,
            blockers: Vec::new(),
        }
    }

    pub(crate) fn can_mutate(&self) -> bool {
        !self.read_only && self.allow_write
    }

    pub(crate) fn record_blocker(&mut self, msg: impl Into<String>) {
        self.approved = false;
        self.blockers.push(msg.into());
    }

    pub(crate) fn approve(&mut self) -> Result<(), &'static str> {
        if !self.blockers.is_empty() {
            return Err("미해결 차단 항목이 있어 승인할 수 없습니다.");
        }
        self.approved = true;
        Ok(())
    }

    pub(crate) fn can_proceed(&self) -> bool {
        self.approved && self.blockers.is_empty()
    }
}

/// One CLI/model entry inside a heterogeneous failover lane (OMH-03 R1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ModelEntry {
    pub(crate) cli: String,
    pub(crate) model: String,
    pub(crate) reasoning_effort: Option<String>,
}

/// Lane-based CLI/model failover chain that never auto-switches user accounts (OMH-03 R1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ModelChain {
    pub(crate) lane: String,
    pub(crate) entries: Vec<ModelEntry>,
    pub(crate) allow_account_switch: bool,
}

impl ModelChain {
    pub(crate) fn new(lane: impl Into<String>, entries: Vec<ModelEntry>) -> Self {
        Self {
            lane: lane.into(),
            entries,
            allow_account_switch: false,
        }
    }

    pub(crate) fn is_account_switch_allowed(&self) -> bool {
        false
    }

    pub(crate) fn next_fallback(&self, failed_index: usize) -> Option<&ModelEntry> {
        self.entries.get(failed_index.checked_add(1)?)
    }

    pub(crate) fn select_available<F>(&self, mut is_ready: F) -> Option<(usize, &ModelEntry)>
    where
        F: FnMut(&ModelEntry) -> bool,
    {
        self.entries.iter().enumerate().find(|(_, e)| is_ready(e))
    }
}

/// Task slot tracked with optimistic concurrency revision (#60 [4]).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TaskSlot {
    pub(crate) id: String,
    pub(crate) status: String,
    pub(crate) owner: Option<String>,
    pub(crate) revision: u64,
}

/// Optimistic CAS error on stale revision or missing task.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum CasError {
    NotFound,
    Conflict { expected: u64, actual: u64 },
}

/// In-memory task board enforcing optimistic revision CAS transitions (#60 [4]).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CasTaskBoard {
    pub(crate) tasks: BTreeMap<String, TaskSlot>,
}

impl CasTaskBoard {
    pub(crate) fn new() -> Self {
        Self::default()
    }

    pub(crate) fn insert(
        &mut self,
        id: impl Into<String>,
        status: impl Into<String>,
        owner: Option<String>,
    ) -> u64 {
        let id = id.into();
        let slot = TaskSlot {
            id: id.clone(),
            status: status.into(),
            owner,
            revision: 1,
        };
        self.tasks.insert(id, slot);
        1
    }

    pub(crate) fn transition(
        &mut self,
        id: &str,
        expected_revision: u64,
        next_status: impl Into<String>,
        next_owner: Option<String>,
    ) -> Result<u64, CasError> {
        let slot = self.tasks.get_mut(id).ok_or(CasError::NotFound)?;
        if slot.revision != expected_revision {
            return Err(CasError::Conflict {
                expected: expected_revision,
                actual: slot.revision,
            });
        }
        slot.status = next_status.into();
        slot.owner = next_owner;
        slot.revision = slot.revision.saturating_add(1);
        Ok(slot.revision)
    }

    pub(crate) fn get(&self, id: &str) -> Option<&TaskSlot> {
        self.tasks.get(id)
    }
}

/// Detects overlapping file ownership planned across sibling agents (OMH-05 O6).
pub(crate) fn detect_sibling_overlaps(
    planned_by_agent: &BTreeMap<String, Vec<String>>,
) -> Vec<V> {
    let mut owners: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for (agent, paths) in planned_by_agent {
        for raw in paths {
            let norm = normalize_rel_path(raw);
            if norm.is_empty() {
                continue;
            }
            owners.entry(norm).or_default().insert(agent.clone());
        }
    }
    owners
        .into_iter()
        .filter(|(_, agents)| agents.len() >= 2)
        .map(|(path, agents)| {
            json!({
                "path": path,
                "agents": agents.into_iter().collect::<Vec<_>>(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evidence_tier_and_failure_origin_labels() {
        assert!(EvidenceTier::Prepared < EvidenceTier::Observed);
        assert!(EvidenceTier::Observed < EvidenceTier::Verified);
        assert!(!EvidenceTier::Observed.is_verified());
        assert!(EvidenceTier::Verified.is_verified());
        assert_eq!(EvidenceTier::Verified.as_str(), "verified");
        assert_eq!(FailureOrigin::Introduced.as_str(), "introduced");
        assert_eq!(FailureOrigin::PreExisting.as_str(), "pre_existing");
    }

    #[test]
    fn working_tree_fingerprint_is_deterministic_and_sensitive() {
        let a = working_tree_fingerprint(&[("b.rs", "hash2"), ("src\\a.rs", "hash1")]);
        let b = working_tree_fingerprint(&[("src/a.rs", "hash1"), ("b.rs", "hash2")]);
        let c = working_tree_fingerprint(&[("src/a.rs", "hash1"), ("b.rs", "hash3")]);
        assert_eq!(a, b);
        assert_eq!(a.len(), 64);
        assert_ne!(a, c);
    }

    #[test]
    fn lint_false_completion_flags_unverified_claims_only() {
        assert!(lint_false_completion("작업을 완료했습니다. all tests pass.", true).is_empty());
        let flagged = lint_false_completion("구현을 완료했습니다. All tests pass and verified.", false);
        assert!(flagged.contains(&"완료했습니다"));
        assert!(flagged.contains(&"all tests pass"));
        assert!(flagged.contains(&"verified"));
        let safe = lint_false_completion("status is unverified; not verified yet.", false);
        assert!(safe.is_empty());
    }

    #[test]
    fn handoff_risk_scan_reports_sensitive_and_traversal_paths() {
        let clean = handoff_risk_scan(&["src/main.rs", "docs/notes.md"], &["internal-dump"]);
        assert_eq!(clean["safe"], true);
        assert_eq!(clean["riskyCount"], 0);

        let risky = handoff_risk_scan(
            &["src/main.rs", ".env.local", "../secret.txt", "data/internal-dump.json"],
            &["internal-dump"],
        );
        assert_eq!(risky["safe"], false);
        assert_eq!(risky["riskyCount"], 3);
    }

    #[test]
    fn visual_qa_report_and_read_only_gate() {
        let pass = WebVisualQaReport::evaluate("1280x720", false, 0, 0);
        assert!(pass.is_pass());
        assert_eq!(pass.status, "pass");
        let fail = WebVisualQaReport::evaluate("390x844", true, 0, 1);
        assert!(!fail.is_pass());
        assert_eq!(fail.status, "fail");

        let mut gate = ReadOnlyReviewGate::new(true);
        assert!(!gate.can_mutate());
        gate.record_blocker("console error");
        assert!(gate.approve().is_err());
        assert!(!gate.can_proceed());

        let mut clear_gate = ReadOnlyReviewGate::new(true);
        assert!(clear_gate.approve().is_ok());
        assert!(clear_gate.can_proceed());
    }

    #[test]
    fn model_chain_fails_over_without_account_switching() {
        let chain = ModelChain::new(
            "verification",
            vec![
                ModelEntry {
                    cli: "codex".into(),
                    model: "gpt-5".into(),
                    reasoning_effort: Some("high".into()),
                },
                ModelEntry {
                    cli: "claude".into(),
                    model: "opus".into(),
                    reasoning_effort: Some("medium".into()),
                },
            ],
        );
        assert!(!chain.allow_account_switch);
        assert!(!chain.is_account_switch_allowed());
        assert_eq!(chain.next_fallback(0).unwrap().cli, "claude");
        assert!(chain.next_fallback(1).is_none());
        let (idx, entry) = chain.select_available(|e| e.cli == "claude").unwrap();
        assert_eq!(idx, 1);
        assert_eq!(entry.reasoning_effort.as_deref(), Some("medium"));
    }

    #[test]
    fn cas_task_board_rejects_stale_revision() {
        let mut board = CasTaskBoard::new();
        let rev = board.insert("task-1", "todo", None);
        assert_eq!(rev, 1);
        let rev2 = board
            .transition("task-1", 1, "running", Some("worker-j2".into()))
            .unwrap();
        assert_eq!(rev2, 2);
        assert_eq!(
            board.transition("task-1", 1, "done", None),
            Err(CasError::Conflict {
                expected: 1,
                actual: 2
            })
        );
        assert_eq!(board.get("task-1").unwrap().status, "running");
        assert_eq!(board.transition("missing", 1, "done", None), Err(CasError::NotFound));
    }

    #[test]
    fn detect_sibling_overlaps_normalizes_and_deduplicates() {
        let mut planned = BTreeMap::new();
        planned.insert(
            "j1".to_owned(),
            vec!["./src/app.rs".to_owned(), "src/only_j1.rs".to_owned()],
        );
        planned.insert(
            "j2".to_owned(),
            vec!["src\\app.rs".to_owned(), "src/only_j2.rs".to_owned()],
        );
        planned.insert("j3".to_owned(), vec!["src/app.rs".to_owned()]);
        let overlaps = detect_sibling_overlaps(&planned);
        assert_eq!(overlaps.len(), 1);
        assert_eq!(overlaps[0]["path"], "src/app.rs");
        assert_eq!(overlaps[0]["agents"], json!(["j1", "j2", "j3"]));
    }
}
