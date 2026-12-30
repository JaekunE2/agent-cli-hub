use super::*;
#[test]
fn registered_local_app_and_stripped_inputs(){
    let v=json!({"apps":[{"id":"dots-relay"},{"type":"url","entryUrl":"http://127.0.0.1:4792/",
        "id":"installed","storeSource":{"manifestId":"ai-relay"},"env":{"DOTS_RELAY_PORT":"4831"}}]});
    let (a,port)=resolve(&v).unwrap();
    assert_eq!(a["id"],"installed");
    assert_eq!(port,4831);
    assert!(resolve(&json!({"apps":[{"id":"dots-relay","env":{"DOTS_RELAY_PORT":"7777"}}]})).is_err());
    let b=json!({"location":"other","paused":true,"maxTurns":8});
    assert_eq!(body("config",&b).unwrap(),Some(json!({"paused":true,"maxTurns":8})));
    assert_eq!(body("thread/P3/toggle",&b).unwrap(),Some(json!({"paused":true})));
    for p in ["other","thread/../toggle","thread/q7/reset","thread/P2/reset/next"]{assert!(body(p,&b).is_err())}
}
