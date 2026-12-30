use super::*;
use crate::history::{clean,goal::Goal};
const A:&str="aa1111111111111111111111";
const B:&str="bb2222222222222222222222";
#[test]
fn only_reuse_confirmed_rules_in_the_same_generation(){
    let sid="rule-test";
    let mut b=json!({"id":1,"expectedStartedAt":2,"expectedSessionId":sid});
    let full=terminal(&b,A);
    assert!(full.contains("HUB_PROGRESS|ID|"));
    assert_eq!(clean::request(&format!("go{full}")),Some(A));
    let example=format!("문제가 된 예시{full} 다시 확인");
    assert_eq!(clean::message("user",&format!("{example}{full}")),Some(example));
    observe(sid,"codex",Some(B));
    assert_eq!(terminal(&b,A),full);
    observe(sid,"codex",Some(A));
    assert_eq!(terminal(&b,B),format!(" [Hub SMART {B}]"));
    observe(sid,"codex",Some(B));
    b["expectedStartedAt"]=json!(3);
    assert_eq!(terminal(&b,A),full);
    observe(sid,"agy",Some(A));
    let agy=terminal(&b,B);
    assert!(agy.contains(&format!("HUB_PROGRESS|{B}|")));
    assert_eq!(clean::message("user",&format!("go{agy}")).unwrap(),"go");
    forget(sid);
    assert_eq!(terminal(&b,A),full);
}
#[test]
fn compaction_or_new_model_requires_setup_again(){
    let mut goal=Goal::default();
    let make=|model:&str|json!({"type":"turn_context","payload":{"turn_id":"turn","model":model},
        "timestamp":"2026-12-01T11:10:00Z"});
    goal.observe(&make("one"),None);
    let mut event=json!({"type":"response_item","timestamp":"2026-12-01T11:10:01Z",
        "payload":{"type":"message","role":"user"}});
    goal.observe(&event,Some(&format!("go{}",setup(A))));
    event["payload"]["role"]=json!("assistant");
    assert_eq!(goal.acknowledged(),None);
    goal.observe(&event,Some(&format!("[[HUB_PROGRESS|{A}|4|[Task] 시작]]")));
    assert_eq!(goal.acknowledged(),Some(A));
    let mut compressed=goal.clone();
    compressed.observe(&json!({"type":"compacted"}),None);
    assert_eq!(compressed.acknowledged(),None);
    goal.observe(&make("two"),None);
    assert_eq!(goal.acknowledged(),None);
}
