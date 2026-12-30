use super::*;
use std::{fs,time::{Duration,SystemTime}};
#[test]
#[cfg(windows)]
fn locked_receipt_retries_only_the_result(){
    use std::os::windows::fs::OpenOptionsExt;
    let d=tempfile::tempdir().unwrap();
    let path=d.path().join("receipt.json");
    let prior=json!({"hash":"a".repeat(64)}).to_string().into_bytes();
    fs::write(&path,&prior).unwrap();
    let held=fs::OpenOptions::new().read(true).share_mode(1).open(&path).unwrap();
    let ticket=Ticket{path:path.clone(),prior:prior.clone(),pending:false,launch:false};
    ticket.finish(&json!({"ok":true,"immediate":true,"text":"private","details":{}}));
    let found=deferred::lookup(&path,&prior).unwrap();
    assert_eq!(found,json!({"ok":true,"immediate":true}));
    assert_eq!(fs::read(&path).unwrap(),prior);
    assert!(deferred::lookup(&path,b"unrelated").is_none());
    drop(held);
    assert!(deferred::lookup(&path,&prior).is_some());
    assert!(deferred::lookup(&path,&prior).is_none());
    let doc:V=serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
    assert_eq!(doc["result"],found);
}
#[test]
fn sweep_keeps_pending_and_unrelated_files(){
    let d=tempfile::tempdir().unwrap();
    let p=|name:&str|d.path().join(format!("{name}.json"));
    let done=p(&"a".repeat(64));
    let open=p(&"b".repeat(64));
    let other=p("notes");
    let result=json!({"hash":"c".repeat(64),"result":{"ok":true}}).to_string();
    fs::write(&done,&result).unwrap();
    fs::write(&open,json!({"hash":"b".repeat(64)}).to_string()).unwrap();
    fs::write(&other,&result).unwrap();
    let now=SystemTime::now();
    retention::sweep(d.path().to_owned(),now);
    assert!(done.is_file());
    retention::sweep(d.path().to_owned(),now+Duration::from_secs(8*86400));
    assert!(!done.exists()&&open.is_file()&&other.is_file())
}
