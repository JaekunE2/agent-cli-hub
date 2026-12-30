mod agent;
mod agy;
mod checkpoint;
mod claude_limits;
mod delivery;
mod dispatch;
mod schedule;
mod scheduler;
mod gateway;
mod hub_rules;
mod memory_rank;
mod rank;
mod pdf;
mod review;
mod project;
mod research_state;
mod gateway_http;
mod gateway_ws;
mod ownership;
mod pty;
mod pty_io;
mod recovery;
mod session;
mod usage;
mod usage_api;
mod layout;
mod layout_api;
mod prefs;
mod receipts;
mod receipts_api;
mod alerts;
mod alert_api;
mod project_cards;
mod remote_rows;
mod remote_rows_api;
#[path="bin/ptyhost/answer.rs"] mod answer;
#[path="bin/ptyhost/text_patch.rs"] mod text_patch;
mod terminal_stream;
mod stream_receipts;

#[napi_derive::napi]
pub fn catalog_hits(rows: Vec<String>, query: String) -> Vec<u32> {
    let needle = query.to_lowercase();
    rows.iter().enumerate()
        .filter(|(_, row)| row.to_lowercase().contains(&needle))
        .map(|(i, _)| i as u32).collect()
}
