use super::*;
use crate::history::{catalog,reader};
use std::{fs,io::Write};

fn fixture(src:&Source,n:usize){
    let meta=json!({"type":"session_meta","payload":{"id":src.id}});
    let user=json!({"type":"response_item","payload":{"type":"message","role":"user","content":"hello"}});
    let output=json!({"type":"response_item","payload":{"type":"function_call_output","output":"x".repeat(n)}});
    fs::write(&src.path,format!("{meta}\n{user}\n{}\n{output}\n",context())).unwrap();
}

#[test]
fn long_tool_output_uses_bounded_fallback_and_invalidates_on_change(){
    let dir=tempfile::tempdir().unwrap();
    let mut src=source("codex",dir.path());
    src.id="76543210-aaaa-4bbb-8ccc-111111111112".into();
    fixture(&src,130000);
    src.mtime=fs::metadata(&src.path).unwrap().modified().unwrap();
    assert!(reader::preview(&src).unwrap().model.is_none());
    let mut budget=1;
    let hint=catalog::recent(&src,&mut budget).unwrap().model.unwrap();
    assert_eq!(hint.model,"gpt-6.3");
    assert_eq!(budget,0);
    catalog::remember(src.clone());
    let live=||catalog::live_model(&src.id,"codex");
    assert_eq!(live().unwrap().effort.as_deref(),Some("high"));
    let mut out=fs::OpenOptions::new().append(true).open(&src.path).unwrap();
    writeln!(out,"{}",json!({"type":"event_msg","payload":{"type":"task_started"}})).unwrap();
    assert!(live().is_none());
    writeln!(out,"{}",json!({"type":"turn_context","timestamp":2600,"payload":{"model":"gpt-5.4"}})).unwrap();
    let next=live().unwrap();
    assert_eq!(next.model,"gpt-5.4");
    assert!(next.effort.is_none());
}

#[test]
fn cold_list_has_a_read_limit(){
    let dir=tempfile::tempdir().unwrap();
    let mut src=source("codex",dir.path());
    src.id="76543210-aaaa-4bbb-8ccc-111111111113".into();
    fixture(&src,600000);
    src.mtime=fs::metadata(&src.path).unwrap().modified().unwrap();
    let mut budget=0;
    let first=catalog::recent(&src,&mut budget).unwrap();
    assert!(!first.extended&&first.model.is_none());
    let large=catalog::recent(&src,&mut 1).unwrap();
    assert!(large.extended&&large.model.is_none());
    let index=crate::history::index::get(&src).unwrap();
    index.lock().unwrap().refresh(&src).unwrap();
    let cached=catalog::recent(&src,&mut budget).unwrap();
    assert_eq!(cached.model.unwrap().model,"gpt-6.3");
}
