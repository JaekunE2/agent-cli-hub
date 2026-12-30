use regex::Regex;
use serde_json::{json, Value as V};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashMap},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        LazyLock,
    },
    time::{SystemTime, UNIX_EPOCH},
};

pub const DEFAULT_SPILL_THRESHOLD: usize = 16_000;
pub const DEFAULT_SPILL_PREVIEW: usize = 1_200;
pub const DEFAULT_PROMPT_CHAR_BUDGET: usize = 120_000;
pub const MIN_PROMPT_CHAR_BUDGET: usize = 4_000;
pub const MAX_PROMPT_CHAR_BUDGET: usize = 400_000;

static SPILL_SEQ: AtomicU64 = AtomicU64::new(0);
static NORM_HEX: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\b0x[0-9a-fA-F]+\b").unwrap());
static NORM_LONG_HEX: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\b[0-9a-fA-F]{16,}\b").unwrap());
static NORM_NUM: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\b\d+\b").unwrap());
static NORM_WS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\s+").unwrap());

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[allow(dead_code)]
pub struct SpillPolicy {
    pub threshold_chars: usize,
    pub preview_chars: usize,
}

impl Default for SpillPolicy {
    fn default() -> Self {
        Self {
            threshold_chars: DEFAULT_SPILL_THRESHOLD,
            preview_chars: DEFAULT_SPILL_PREVIEW,
        }
    }
}

pub fn default_spill_dir() -> PathBuf {
    std::env::temp_dir().join("agent-cli-hub-spill")
}

fn preview_slice(raw: &str, max_chars: usize) -> String {
    raw.chars().take(max_chars).collect()
}

fn spill_file_name(raw: &str) -> String {
    let seq = SPILL_SEQ.fetch_add(1, Ordering::Relaxed);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or_default();
    let pid = std::process::id();
    let mut hasher = Sha256::new();
    hasher.update(pid.to_le_bytes());
    hasher.update(seq.to_le_bytes());
    hasher.update(nanos.to_le_bytes());
    hasher.update(raw.len().to_le_bytes());
    hasher.update(raw.as_bytes());
    let digest = crate::hex(&hasher.finalize());
    format!("spill-{}.txt", &digest[..16])
}

#[allow(dead_code)]
pub fn prune_with_policy(raw: &str, policy: &SpillPolicy, spill_dir: &Path) -> V {
    if raw.len() <= policy.threshold_chars {
        return json!({
            "spilled": false,
            "content": raw,
        });
    }
    let preview_cap = policy.preview_chars.min(policy.threshold_chars.max(1));
    let preview = preview_slice(raw, preview_cap);
    if std::fs::create_dir_all(spill_dir).is_err() {
        return json!({
            "spilled": false,
            "bytes": raw.len(),
            "content": format!("{preview}\n[readback] spill directory unavailable"),
        });
    }
    let file_path = spill_dir.join(spill_file_name(raw));
    if std::fs::write(&file_path, raw.as_bytes()).is_err() {
        return json!({
            "spilled": false,
            "bytes": raw.len(),
            "content": format!("{preview}\n[readback] spill write failed"),
        });
    }
    let path_str = file_path.to_string_lossy().into_owned();
    json!({
        "spilled": true,
        "path": path_str,
        "bytes": raw.len(),
        "content": format!("{preview}\n[readback] full output saved to {path_str}"),
    })
}

pub fn prune_tool_result(raw: &str, threshold_chars: usize, spill_dir: &Path) -> V {
    let policy = SpillPolicy {
        threshold_chars,
        preview_chars: DEFAULT_SPILL_PREVIEW.min(threshold_chars.max(1)),
    };
    prune_with_policy(raw, &policy, spill_dir)
}

fn canonicalize_json(value: &V) -> V {
    match value {
        V::Object(map) => {
            let sorted: BTreeMap<&String, V> = map
                .iter()
                .map(|(k, v)| (k, canonicalize_json(v)))
                .collect();
            let mut out = serde_json::Map::new();
            for (k, v) in sorted {
                out.insert(k.clone(), v);
            }
            V::Object(out)
        }
        V::Array(items) => V::Array(items.iter().map(canonicalize_json).collect()),
        other => other.clone(),
    }
}

pub fn canonical_args_sha256(args_json: &str) -> String {
    let normalized = match serde_json::from_str::<V>(args_json) {
        Ok(val) => canonicalize_json(&val).to_string(),
        Err(_) => args_json.trim().to_owned(),
    };
    crate::hex(&Sha256::digest(normalized.as_bytes()))
}

#[derive(Default)]
pub struct RepeatToolTracker {
    counts: HashMap<(String, String), u32>,
}

impl RepeatToolTracker {
    pub fn record(&mut self, tool_name: &str, args_json: &str) -> Option<String> {
        let key = (tool_name.to_owned(), canonical_args_sha256(args_json));
        let count = self.counts.entry(key).or_insert(0);
        *count = count.saturating_add(1);
        match *count {
            3 | 5 | 8 => Some(format!(
                "[repeat-tool-reminder] `{tool_name}` called {count} times with identical arguments. Verify whether progress is being made or adjust your strategy."
            )),
            _ => None,
        }
    }

    #[allow(dead_code)]
    pub fn count(&self, tool_name: &str, args_json: &str) -> u32 {
        let key = (tool_name.to_owned(), canonical_args_sha256(args_json));
        self.counts.get(&key).copied().unwrap_or(0)
    }

    #[allow(dead_code)]
    pub fn reset(&mut self) {
        self.counts.clear();
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
#[allow(dead_code)]
pub struct NudgeBudget {
    plan_ts_ms: u64,
    max_nudges: u32,
    used: u32,
    min_interval_ms: u64,
    last_nudge_ms: Option<u64>,
}

#[allow(dead_code)]
impl NudgeBudget {
    pub fn new(plan_ts_ms: u64, max_nudges: u32, min_interval_ms: u64) -> Self {
        Self {
            plan_ts_ms,
            max_nudges,
            used: 0,
            min_interval_ms,
            last_nudge_ms: None,
        }
    }

    pub fn reset_for_plan(&mut self, new_plan_ts_ms: u64) {
        if new_plan_ts_ms != self.plan_ts_ms {
            self.plan_ts_ms = new_plan_ts_ms;
            self.used = 0;
            self.last_nudge_ms = None;
        }
    }

    pub fn try_consume(&mut self, now_ms: u64) -> bool {
        if now_ms < self.plan_ts_ms || self.used >= self.max_nudges {
            return false;
        }
        if let Some(prev) = self.last_nudge_ms {
            if now_ms.saturating_sub(prev) < self.min_interval_ms {
                return false;
            }
        }
        self.used = self.used.saturating_add(1);
        self.last_nudge_ms = Some(now_ms);
        true
    }

    pub fn used(&self) -> u32 {
        self.used
    }

    pub fn remaining(&self) -> u32 {
        self.max_nudges.saturating_sub(self.used)
    }
}

#[allow(dead_code)]
pub struct FailureMender;

#[allow(dead_code)]
impl FailureMender {
    pub fn normalize_signature(raw_error: &str, hub_token: &str) -> String {
        let scrubbed = crate::redaction::clean(raw_error, hub_token);
        let s = NORM_HEX.replace_all(&scrubbed, "<hex>");
        let s = NORM_LONG_HEX.replace_all(&s, "<id>");
        let s = NORM_NUM.replace_all(&s, "<n>");
        let s = NORM_WS.replace_all(s.trim(), " ");
        s.to_ascii_lowercase()
    }

    pub fn correlation_key(raw_error: &str, hub_token: &str) -> String {
        let sig = Self::normalize_signature(raw_error, hub_token);
        crate::hex(&Sha256::digest(sig.as_bytes()))
    }

    pub fn safe_label(raw_error: &str, hub_token: &str, max_chars: usize) -> String {
        let scrubbed = crate::redaction::clean(raw_error, hub_token);
        let single_line = NORM_WS.replace_all(scrubbed.trim(), " ");
        let count = single_line.chars().count();
        if count <= max_chars {
            single_line.into_owned()
        } else {
            let cut: String = single_line.chars().take(max_chars.saturating_sub(3)).collect();
            format!("{cut}...")
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
#[allow(dead_code)]
pub struct FailureCluster {
    pub key: String,
    pub count: usize,
    pub sample_label: String,
}

#[derive(Default)]
#[allow(dead_code)]
pub struct FailureClusterMatrix {
    clusters: BTreeMap<String, FailureCluster>,
}

#[allow(dead_code)]
impl FailureClusterMatrix {
    pub fn record(&mut self, raw_error: &str, hub_token: &str) -> &FailureCluster {
        let key = FailureMender::correlation_key(raw_error, hub_token);
        let entry = self.clusters.entry(key.clone()).or_insert_with(|| FailureCluster {
            key,
            count: 0,
            sample_label: FailureMender::safe_label(raw_error, hub_token, 120),
        });
        entry.count = entry.count.saturating_add(1);
        entry
    }

    pub fn clusters(&self) -> Vec<FailureCluster> {
        let mut list: Vec<FailureCluster> = self.clusters.values().cloned().collect();
        list.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.key.cmp(&b.key)));
        list
    }

    pub fn len(&self) -> usize {
        self.clusters.len()
    }

    pub fn is_empty(&self) -> bool {
        self.clusters.is_empty()
    }
}

pub fn prompt_char_budget(max_ctx_tokens: Option<u64>) -> usize {
    match max_ctx_tokens {
        None => DEFAULT_PROMPT_CHAR_BUDGET,
        Some(tokens) => {
            let scaled = tokens.saturating_mul(3);
            scaled.clamp(MIN_PROMPT_CHAR_BUDGET as u64, MAX_PROMPT_CHAR_BUDGET as u64) as usize
        }
    }
}

#[derive(Default)]
pub struct CachePrefixGuard {
    initial_hash: Option<String>,
    last_hash: Option<String>,
    breaks: usize,
}

impl CachePrefixGuard {
    pub fn prefix_hash(system_prompt: &str, tools_json: &str) -> String {
        let mut hasher = Sha256::new();
        hasher.update((system_prompt.len() as u64).to_le_bytes());
        hasher.update(system_prompt.as_bytes());
        hasher.update((tools_json.len() as u64).to_le_bytes());
        hasher.update(tools_json.as_bytes());
        crate::hex(&hasher.finalize())
    }

    pub fn check(&mut self, system_prompt: &str, tools_json: &str) -> bool {
        let digest = Self::prefix_hash(system_prompt, tools_json);
        match &self.initial_hash {
            None => {
                self.initial_hash = Some(digest.clone());
                self.last_hash = Some(digest);
                true
            }
            Some(expected) if expected == &digest => {
                self.last_hash = Some(digest);
                true
            }
            Some(_) => {
                self.last_hash = Some(digest);
                self.breaks = self.breaks.saturating_add(1);
                false
            }
        }
    }

    #[allow(dead_code)]
    pub fn initial_hash(&self) -> Option<&str> {
        self.initial_hash.as_deref()
    }

    #[allow(dead_code)]
    pub fn breaks(&self) -> usize {
        self.breaks
    }

    #[allow(dead_code)]
    pub fn is_broken(&self) -> bool {
        self.breaks > 0
    }
}

pub fn extract_system_prompt(messages: &[V]) -> &str {
    messages
        .first()
        .filter(|m| m["role"] == "system")
        .and_then(|m| m["content"].as_str())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spill_pruner_respects_threshold_and_writes_readback() {
        let temp = tempfile::tempdir().unwrap();
        let short = prune_tool_result("hello world", 32, temp.path());
        assert_eq!(short["spilled"], false);
        assert_eq!(short["content"], "hello world");

        let long_raw = "A".repeat(200);
        let spilled = prune_tool_result(&long_raw, 40, temp.path());
        assert_eq!(spilled["spilled"], true);
        assert_eq!(spilled["bytes"], 200);
        let saved_path = spilled["path"].as_str().unwrap();
        let content = spilled["content"].as_str().unwrap();
        assert!(content.contains("[readback]"));
        assert!(content.contains(saved_path));
        let disk = std::fs::read_to_string(saved_path).unwrap();
        assert_eq!(disk, long_raw);
        let fname = Path::new(saved_path).file_name().unwrap().to_str().unwrap();
        assert!(fname.starts_with("spill-") && fname.ends_with(".txt"));
    }

    #[test]
    fn repeat_tool_tracker_fires_at_3_5_8_with_canonical_args() {
        let mut tracker = RepeatToolTracker::default();
        let mut fired = Vec::new();
        for i in 1..=9 {
            let args = if i % 2 == 0 {
                r#"{"b":2,"a":1}"#
            } else {
                r#"{"a":1,"b":2}"#
            };
            if tracker.record("read_file", args).is_some() {
                fired.push(i);
            }
        }
        assert_eq!(fired, vec![3, 5, 8]);
        assert_eq!(tracker.count("read_file", r#"{"a":1,"b":2}"#), 9);
        assert!(tracker.record("other_tool", r#"{"a":1,"b":2}"#).is_none());
    }

    #[test]
    fn nudge_budget_enforces_limit_interval_and_plan_reset() {
        let mut budget = NudgeBudget::new(1_000, 2, 500);
        assert!(!budget.try_consume(900));
        assert!(budget.try_consume(1_000));
        assert!(!budget.try_consume(1_200));
        assert!(budget.try_consume(1_500));
        assert!(!budget.try_consume(2_500));
        assert_eq!(budget.remaining(), 0);
        budget.reset_for_plan(1_000);
        assert_eq!(budget.used(), 2);
        budget.reset_for_plan(2_000);
        assert_eq!(budget.used(), 0);
        assert!(budget.try_consume(2_000));
    }

    #[test]
    fn failure_mender_and_cluster_matrix_redact_and_group() {
        let token = "super-secret-hub-token-987654";
        let err1 = format!("timeout at 0x1a2b after 42 ms token={token} api_key=sk-1234567890abcdef1234");
        let err2 = format!("timeout at 0xbeef after 99 ms token={token} api_key=sk-zzzzzzzzzzzzzzzz9999");
        let k1 = FailureMender::correlation_key(&err1, token);
        let k2 = FailureMender::correlation_key(&err2, token);
        assert_eq!(k1, k2);
        let label = FailureMender::safe_label(&err1, token, 120);
        assert!(!label.contains(token));
        assert!(!label.contains("sk-1234567890abcdef1234"));

        let mut matrix = FailureClusterMatrix::default();
        matrix.record(&err1, token);
        matrix.record(&err2, token);
        matrix.record("permission denied on file", token);
        let clusters = matrix.clusters();
        assert_eq!(clusters.len(), 2);
        assert_eq!(clusters[0].count, 2);
        assert_eq!(clusters[1].count, 1);
        assert!(!clusters[0].sample_label.contains(token));
    }

    #[test]
    fn prompt_char_budget_scales_and_clamps() {
        assert_eq!(prompt_char_budget(None), 120_000);
        assert_eq!(prompt_char_budget(Some(500)), 4_000);
        assert_eq!(prompt_char_budget(Some(32_000)), 96_000);
        assert_eq!(prompt_char_budget(Some(500_000)), 400_000);
    }

    #[test]
    fn cache_prefix_guard_detects_breaks_without_boundary_collision() {
        let mut guard = CachePrefixGuard::default();
        assert!(guard.check("ab", "c"));
        assert!(guard.check("ab", "c"));
        assert!(!guard.is_broken());
        assert!(!guard.check("a", "bc"));
        assert!(guard.is_broken());
        assert_eq!(guard.breaks(), 1);
        assert!(guard.check("ab", "c"));
        assert_eq!(guard.breaks(), 1);
    }
}
