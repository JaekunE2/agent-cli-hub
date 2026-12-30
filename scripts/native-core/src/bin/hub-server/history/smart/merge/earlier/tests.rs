use super::*;
use serde_json::json;
#[test]
fn only_a_verified_reply_before_the_new_turn_repairs_a_legacy_end(){
    let old=json!({"agent":"agy","requestId":"a","channel":"terminal","startedAt":10,
        "endedAt":500,"status":"unverified","percent":35,"history":[{"percent":35,"at":14}]});
    let new=json!({"agent":"agy","requestId":"b","channel":"terminal","startedAt":501});
    let proof=json!({"agent":"agy","requestId":"a","status":"done","percent":100,
        "endedAt":490,"message":"ok","history":[{"percent":35,"at":14},{"percent":100,"at":490}]});
    let mut rows=vec![new.clone(),old.clone()];
    append(&mut rows,&proof);
    assert_eq!(rows[1]["status"],"done");
    assert_eq!(rows[1]["endedAt"],490);
    for (field,bad) in [("status",json!("stopped")),("reason",json!("checks")),("endedAt",json!(470))]{
        let mut updated=old.clone();updated[field]=bad;
        let mut rows=vec![new.clone(),updated.clone()];
        append(&mut rows,&proof);
        assert_eq!(rows[1],updated);
    }
}
#[test]
fn codex_stop_requires_both_steering_and_the_exact_saved_boundary(){
    let mut rows=vec![json!({"agent":"codex","requestId":"b","channel":"terminal","startedAt":51}),
        json!({"agent":"codex","requestId":"a","channel":"terminal","status":"stopped","startedAt":2,"endedAt":50})];
    let proof=json!({"agent":"codex","requestId":"a","status":"answered","endedAt":50,"steeredAt":50});
    append(&mut rows,&proof);
    assert_eq!(rows[1]["status"],"stopped");
    rows[0]["startedAt"]=50.into();
    append(&mut rows,&proof);
    assert_eq!(rows[1]["status"],"answered");
}
