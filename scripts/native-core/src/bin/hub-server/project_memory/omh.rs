#![allow(dead_code)]

use serde_json::{Value as V, json};
use std::collections::BTreeSet;

pub(crate) const CLOSET_MAX_CHARS: usize = 500;
pub(crate) const DRAWER_MAX_CHARS: usize = 8_000;

/// UTF-8 safe truncation measured in Unicode scalar values.
pub(crate) fn truncate_utf8_chars(s: &str, max_chars: usize) -> String {
    s.chars().take(max_chars).collect()
}

/// Two-tier memory splitting concise active context (`closet`) and deep detail (`drawer`) (OMH-07 M2).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct TieredMemory {
    pub(crate) closet: String,
    pub(crate) drawer: String,
}

impl TieredMemory {
    pub(crate) fn new(closet: &str, drawer: &str) -> Self {
        Self {
            closet: truncate_utf8_chars(closet.trim(), CLOSET_MAX_CHARS),
            drawer: truncate_utf8_chars(drawer.trim(), DRAWER_MAX_CHARS),
        }
    }

    pub(crate) fn promote_to_closet(&mut self, summary: &str) {
        self.closet = truncate_utf8_chars(summary.trim(), CLOSET_MAX_CHARS);
    }

    pub(crate) fn set_drawer(&mut self, detail: &str) {
        self.drawer = truncate_utf8_chars(detail.trim(), DRAWER_MAX_CHARS);
    }

    pub(crate) fn to_json(&self) -> V {
        json!({
            "closet": self.closet,
            "closetChars": self.closet.chars().count(),
            "closetLimit": CLOSET_MAX_CHARS,
            "drawer": self.drawer,
            "drawerChars": self.drawer.chars().count(),
            "drawerLimit": DRAWER_MAX_CHARS,
        })
    }
}

fn tokenize(text: &str) -> BTreeSet<String> {
    text.to_lowercase()
        .split(|c: char| !c.is_alphanumeric() && c != '_' && c != '-')
        .filter(|tok| tok.chars().count() >= 2)
        .map(str::to_owned)
        .collect()
}

fn jaccard(a: &BTreeSet<String>, b: &BTreeSet<String>) -> f64 {
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    let inter = a.intersection(b).count() as f64;
    let union = a.union(b).count() as f64;
    if union == 0.0 { 0.0 } else { inter / union }
}

/// Recorded decision that was explicitly rejected or declined (OMH-07 M3).
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct RejectedDecision {
    pub(crate) summary: String,
    pub(crate) reason: String,
    tokens: BTreeSet<String>,
}

/// Store detecting re-proposal of previously rejected decisions (OMH-07 M3).
#[derive(Debug, Clone, Default)]
pub(crate) struct RejectedDecisionStore {
    entries: Vec<RejectedDecision>,
}

impl RejectedDecisionStore {
    pub(crate) fn new() -> Self {
        Self::default()
    }

    pub(crate) fn record(&mut self, summary: impl Into<String>, reason: impl Into<String>) {
        let summary = summary.into();
        let reason = reason.into();
        let tokens = tokenize(&summary);
        self.entries.push(RejectedDecision {
            summary,
            reason,
            tokens,
        });
    }

    pub(crate) fn entries(&self) -> &[RejectedDecision] {
        &self.entries
    }

    pub(crate) fn check_reproposal(
        &self,
        candidate: &str,
        threshold: f64,
    ) -> Option<(&RejectedDecision, f64)> {
        let cand_tokens = tokenize(candidate);
        if cand_tokens.is_empty() {
            return None;
        }
        let mut best: Option<(&RejectedDecision, f64)> = None;
        for entry in &self.entries {
            let score = jaccard(&cand_tokens, &entry.tokens);
            if score >= threshold && best.is_none_or(|(_, prev)| score > prev) {
                best = Some((entry, score));
            }
        }
        best
    }
}

/// Conservative token estimate weighting Hangul/CJK chars higher than ASCII.
pub(crate) fn estimate_tokens(text: &str) -> usize {
    let mut quarter_tokens = 0usize;
    for c in text.chars() {
        quarter_tokens += if c.is_ascii() { 1 } else { 3 };
    }
    quarter_tokens.div_ceil(4)
}

/// Packs `(title, body)` recall entries into `token_budget` with `shouldFlush` at >= 80% usage (OMH-07 M4).
pub(crate) fn build_recall_pack(items: &[(String, String)], token_budget: usize) -> V {
    let mut packed = Vec::new();
    let mut used = 0usize;
    let mut dropped = 0usize;
    for (title, body) in items {
        let cost = estimate_tokens(title).saturating_add(estimate_tokens(body));
        if used.saturating_add(cost) <= token_budget {
            used = used.saturating_add(cost);
            packed.push(json!({
                "title": title,
                "body": body,
                "tokens": cost,
            }));
        } else {
            dropped = dropped.saturating_add(1);
        }
    }
    let should_flush = token_budget > 0 && used.saturating_mul(100) >= token_budget.saturating_mul(80);
    let usage_ratio = if token_budget == 0 {
        0.0
    } else {
        (used as f64) / (token_budget as f64)
    };
    json!({
        "items": packed,
        "usedTokens": used,
        "tokenBudget": token_budget,
        "usageRatio": usage_ratio,
        "droppedCount": dropped,
        "shouldFlush": should_flush,
    })
}

/// Lightweight task-scoped capability projection returning top relevant skill IDs (OMH-07 M5).
pub(crate) fn project_task_skills(task_text: &str, skills: &[(&str, &str)]) -> Vec<String> {
    let task_tokens = tokenize(task_text);
    let task_lower = task_text.to_lowercase();
    let mut scored: Vec<(usize, &str)> = Vec::new();
    for &(id, desc) in skills {
        let mut score = 0usize;
        let id_lower = id.to_lowercase();
        if !id_lower.is_empty() && task_lower.contains(&id_lower) {
            score += 4;
        }
        let id_tokens = tokenize(&id.replace(['-', '_'], " "));
        let desc_tokens = tokenize(desc);
        for tok in &task_tokens {
            if id_tokens.contains(tok) {
                score += 3;
            }
            if desc_tokens.contains(tok) {
                score += 1;
            }
        }
        if score > 0 {
            scored.push((score, id));
        }
    }
    scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(b.1)));
    scored.into_iter().take(5).map(|(_, id)| id.to_owned()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tiered_memory_enforces_utf8_safe_limits() {
        let long_closet: String = "가".repeat(CLOSET_MAX_CHARS + 50);
        let long_drawer: String = "한".repeat(DRAWER_MAX_CHARS + 120);
        let mem = TieredMemory::new(&long_closet, &long_drawer);
        assert_eq!(mem.closet.chars().count(), CLOSET_MAX_CHARS);
        assert_eq!(mem.drawer.chars().count(), DRAWER_MAX_CHARS);
        assert_eq!(mem.to_json()["closetChars"], CLOSET_MAX_CHARS);
        assert_eq!(mem.to_json()["drawerChars"], DRAWER_MAX_CHARS);
    }

    #[test]
    fn rejected_decision_store_flags_similar_reproposal() {
        let mut store = RejectedDecisionStore::new();
        store.record(
            "auto switch user account on quota limit",
            "사용자 계정 전환은 명시적 요청 시에만 수행",
        );
        let hit = store.check_reproposal("auto switch user account on limit", 0.5);
        assert!(hit.is_some());
        let (entry, score) = hit.unwrap();
        assert!(score >= 0.5);
        assert!(entry.reason.contains("명시적 요청"));
        assert!(store.check_reproposal("run cargo test locked", 0.5).is_none());
    }

    #[test]
    fn build_recall_pack_signals_flush_at_80_percent() {
        let items = vec![
            ("A".to_owned(), "x".repeat(320)), // 80 + 1 tokens
            ("B".to_owned(), "y".repeat(200)), // won't fit in 100
        ];
        let pack = build_recall_pack(&items, 100);
        assert_eq!(pack["items"].as_array().unwrap().len(), 1);
        assert_eq!(pack["droppedCount"], 1);
        assert_eq!(pack["shouldFlush"], true);

        let small = build_recall_pack(&[("A".to_owned(), "hello".to_owned())], 100);
        assert_eq!(small["shouldFlush"], false);
        assert_eq!(small["droppedCount"], 0);
    }

    #[test]
    fn project_task_skills_ranks_relevant_ids_first() {
        let skills = [
            ("rust-audit", "Audit cargo dependencies and memory safety"),
            ("ui-design-studio", "Design frontend dashboard components and CSS"),
            ("hangeul-gosu", "한글 HWPX 보고서 작성 및 점검"),
        ];
        let top = project_task_skills("frontend dashboard UI CSS polish", &skills);
        assert_eq!(top.first().map(String::as_str), Some("ui-design-studio"));
        assert!(!top.contains(&"hangeul-gosu".to_owned()));
    }
}
