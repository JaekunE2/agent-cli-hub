use super::*;
#[test]
fn changed_arguments_cluster_by_failure_and_progress_replenishes(){
    let mut n=Nudges::new(now());
    let mut alerts=vec![];
    for i in 1..=10{
        let msg=json!({"ok":false,"stderr":format!("test failed at line {i} synthetic-secret")});
        let call=json!({"name":"run_command","arguments":format!(r#"{{"retry":{i}}}"#)});
        if let Some(note)=n.observe(&call,&msg.to_string(),"synthetic-secret"){
            assert!(note.contains("failure-mender"));
            alerts.push(i);
        }
    }
    assert_eq!(alerts,[3,5,8]);
    let result=n.metrics();
    assert_eq!(result["failureGroups"],1);
    assert_eq!(result["clusters"][0]["count"],10);
    assert!(!result.to_string().contains("synthetic-secret"));
    let file=json!({"name":"read_file","arguments":"{}"});
    for _ in 1..=3{n.observe(&file,"{\"text\":\"changed\"}","");}
    assert_eq!(n.metrics()["reminders"],4);
}
