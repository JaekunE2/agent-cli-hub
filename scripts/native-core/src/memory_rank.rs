use napi_derive::napi;
use std::collections::HashSet;

#[napi(object)]
pub struct MemoryCandidate {
    pub key: String,
    pub request: String,
    pub body: String,
    pub kind: String,
    pub same: bool,
    pub group: bool,
}

#[napi(object)]
pub struct MemoryHit {
    pub index: u32,
    pub score: u32,
}

fn score(words: &[String], request: &str, body: &str, kind: &str,
         follow: bool, same: bool, group: bool) -> Option<u32> {
    let mut points = 0;
    for word in words {
        if request.contains(word) { points += 4; }
        else if body.contains(word) { points += 1; }
    }
    if kind == "사용자 선호" { points += 1; }
    if points == 0 && !follow { return None; }
    if same { points += 2; } else if group { points += 1; }
    if kind == "결정" && !follow { points += 2; }
    Some(points)
}

#[napi]
pub fn memory_score(words: Vec<String>, request: String, body: String, kind: String,
                    follow: bool, same: bool, group: bool) -> Option<u32> {
    score(&words, &request, &body, &kind, follow, same, group)
}

#[napi]
pub fn memory_rank(words: Vec<String>, rows: Vec<MemoryCandidate>, follow: bool) -> Vec<MemoryHit> {
    let mut used = HashSet::new();
    let mut best: Vec<MemoryHit> = Vec::with_capacity(4);
    for (i, row) in rows.iter().enumerate() {
        // Notes arrive newest first. A newer decision supersedes an older one even on a miss.
        if !used.insert(&row.key) { continue; }
        let Some(score) = score(&words, &row.request, &row.body, &row.kind, follow, row.same, row.group)
            else { continue };
        let pos = best.iter().position(|h| h.score < score).unwrap_or(best.len());
        if pos < 3 {
            best.insert(pos, MemoryHit { index: i as u32, score });
            best.truncate(3);
        }
    }
    best
}
