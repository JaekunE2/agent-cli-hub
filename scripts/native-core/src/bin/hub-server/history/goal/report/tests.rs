use super::*;
const KEY:&str="aaaaaaaaaaaaaaaaaaaaaaaa";
fn event(p:i32)->String{format!("[[HUB_PROGRESS|{KEY}|{p}|[Test] 검사]]")}
#[test]
fn completion_requires_final_reply_and_resolved_checks(){
    for (next,want) in [("done","done"),("failed","unverified"),("running","unverified")]{
        let mut r=Report::new(KEY,"codex","structured","src",1);
        r.report(&event(30),2);
        r.tool("check","failed",3);
        r.tool("check",next,4);
        r.report(&event(100),5);
        r.finish("검증", "done",6);
        assert_eq!(r.value()["status"],want);
    }
    let mut r=Report::new(KEY,"codex","direct","src",1);
    r.report(&event(100),2);
    r.tool("check","running",3);
    r.tool("check","done",4);
    r.finish("결과","done",5);
    assert_ne!(r.value()["percent"],100)
}
#[test]
fn records_each_wait_once_and_closes_it_before_error(){
    let mut r=Report::new(KEY,"codex","structured","src",1);
    assert!(r.waiting(true,2));
    assert!(!r.waiting(true,3));
    assert!(r.waiting(false,4));
    assert!(!r.waiting(false,5));
    assert!(r.waiting(true,6));
    r.finish("","failed",7);
    assert_eq!(r.value()["waits"],json!([{"start":2,"end":4,"kind":"waiting"},{"start":6,"end":7,"kind":"waiting"}]));
    assert!(!r.waiting(true,8));
}
