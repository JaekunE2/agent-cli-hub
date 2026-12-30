use napi_derive::napi;
use std::collections::{HashMap, HashSet};

#[napi(object)]
pub struct Delivery {
    pub since: f64,
    pub created: f64,
    pub meeting: bool,
    pub duplicate: bool,
    pub session: String,
    pub recipient: String,
    pub sender: String,
    pub task: String,
    pub requested: String,
    pub delegated: bool,
    pub kind: String,
    pub delivered: bool,
    pub stale: bool,
}

#[napi]
pub fn can_deliver(m: Delivery) -> bool {
    (m.created > m.since || (m.meeting && m.created == m.since))
        && !m.duplicate
        && m.session == m.recipient
        && m.sender != m.session
        && (m.requested.is_empty() || m.task == m.requested)
        && !m.delegated
        && match m.kind.as_str() {
            "question" => m.delivered,
            "reply" => !m.stale,
            _ => false,
        }
}

#[napi(object)]
pub struct Run {
    pub id: String,
    pub schedule: String,
    pub revision: f64,
    pub uncertain: bool,
    pub busy: bool,
    pub failed: bool,
    pub parent: String,
    pub source: String,
}
#[napi(object)]
pub struct Schedule {
    pub id: String,
    pub revision: f64,
    pub archived: bool,
    pub session: String,
    pub trigger: String,
}

#[napi]
pub fn retry_indexes(runs: Vec<Run>, items: Vec<Schedule>) -> Vec<u32> {
    let mut latest = HashMap::new();
    let mut busy = HashSet::new();
    for (i, r) in runs.iter().enumerate() {
        if r.uncertain {
            return vec![];
        }
        if r.busy {
            busy.insert(&r.schedule);
        }
        latest.entry(&r.schedule).or_insert(i);
    }
    let active: HashSet<_> = items
        .iter()
        .map(|s| &s.trigger)
        .filter(|s| !s.is_empty())
        .collect();
    let mut out = vec![];
    for item in &items {
        let Some(&i) = latest.get(&item.id) else {
            continue;
        };
        let run = &runs[i];
        if item.archived || busy.contains(&item.id) || !run.failed || run.revision != item.revision
        {
            continue;
        }
        if !run.parent.is_empty()
            && latest.get(&run.source).map(|&k| &runs[k].id) != Some(&run.parent)
        {
            continue;
        }
        if !active.contains(&item.session) {
            out.push(i as u32);
        }
    }
    out
}
