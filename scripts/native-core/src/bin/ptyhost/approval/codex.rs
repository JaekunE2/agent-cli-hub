use super::*;
use regex::Regex;
use std::sync::LazyLock;

#[derive(Default,Clone,Copy,PartialEq,Eq,Debug)]
pub(crate) enum Signal { #[default] Unknown, Busy, Ready }

pub(crate) fn signal(rows:&[String])->Signal {
    // Narrow Codex screens truncate the shortcut and sometimes its closing parenthesis.
    static SPINNER:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"(?i)^\s*[◦•]\s+Working\s*\(\d+[hms](?:\s+\d+[hms])*\s*[•·]\s*esc\b"
    ).unwrap());
    let mut prompt=false;
    for row in rows.iter().rev().take(16){
        let s=row.trim();
        if SPINNER.is_match(s){return Signal::Busy}
        if s.starts_with("› ")||s=="›"{
            if prompt{break}
            prompt=true;
        }
        if prompt&&(s.contains("Conversation interrupted")||s.starts_with("Worked for ")||
            s.starts_with("─ Worked for ")){return Signal::Ready}
    }
    Signal::Unknown
}

pub(super) fn decorate(t:&Term,row:&mut V){
    if t.agent()!="codex"||row["status"]!="unknown"||!current(t)||t.output_at<t.write{return}
    match t.prompt.codex {
        Signal::Busy=>{row["status"]=json!("busy");row["appReady"]=json!(false)}
        Signal::Ready=>row["status"]=json!("idle"),
        _=>()
    }
}

#[test]
fn narrow_turn_and_old_output(){
    let scan=|rows:&[&str]|signal(&rows.iter().map(|s|s.to_string()).collect::<Vec<_>>());
    let busy="◦ Working (13m 14s • esc to interr…";
    assert_eq!(scan(&[busy,"› Ask Codex to do anything"]),Signal::Busy);
    assert_eq!(scan(&["• Working (2s • esc to interrupt)","› "]),Signal::Busy);
    assert_eq!(scan(&[busy,"■ Conversation interrupted","› Ask anything"]),Signal::Ready);
    assert_eq!(scan(&[busy,"─ Worked for 50s ─","› "]),Signal::Ready);
    assert_eq!(scan(&["› explain esc to interrupt","› "]),Signal::Unknown);
}