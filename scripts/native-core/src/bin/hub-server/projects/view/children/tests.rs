use super::*;
#[test]
fn three_children_have_one_stable_summary_with_failure(){
    let mut project=json!({"id":"p","tasks":[
        {"id":"main","stage":"planned"},
        {"parentId":"main","id":"a","stage":"done","lastRun":{"runId":"secret-marker","startedAt":1,"endedAt":2}},
        {"parentId":"main","id":"b","stage":"done"},
        {"parentId":"main","id":"c","stage":"doing","reviewStatus":"error","reviewNote":"secret-marker"},
        {"parentId":"main","id":"main","stage":"planned"}
    ]});
    let a=collect(&project);
    let list=project["tasks"].as_array_mut().unwrap();
    list.push(list[3].clone());
    list.reverse();
    let b=collect(&project);
    assert_eq!(a,b);
    assert_eq!(b.len(),1);
    assert_eq!(b["main"]["counts"],json!({"done":2,"failed":1}));
    assert_eq!(b["main"]["terminal"],true);
    assert!(!b["main"].to_string().contains("secret-marker"));
    assert_eq!(b["main"]["items"][2]["reason"],"실행 또는 검증 실패");
    assert_eq!(classify::status(&json!({"lastRun":{"apiState":"uncertain"}})).0,"delayed");
    assert_eq!(classify::status(&json!({"lastRun":{"cancelled":true}})).0,"cancelled");
}
