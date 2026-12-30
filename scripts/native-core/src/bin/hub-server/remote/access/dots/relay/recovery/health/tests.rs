use super::*;
#[test]
fn offline_requires_same_successful_start(){
    let mut h=Health::default();
    let mut run=json!({"runId":"first","actionId":"start","status":"ok"});
    let down=json!({"offline":true});
    assert!(h.change(&down,&V::Null,1).is_none());
    assert!(h.change(&down,&run,2).is_none());
    run["runId"]="new".into();
    assert!(h.change(&down,&run,3).is_none());
    let change=h.change(&down,&run,4).unwrap();
    assert_eq!(change.error,Some("RELAY_OFFLINE"));
    assert_eq!(change.occurrence,"new");
    assert!(h.change(&down,&run,5).is_none());
    assert!(h.change(&json!({"paused":true}),&run,6).is_none());
    let stop=json!({"runId":"ok","actionId":"stop","status":"ok"});
    assert_eq!(h.change(&down,&stop,7).unwrap().error,None);
    assert!(h.change(&down,&stop,8).is_none());
}
#[test]
fn suppress_single_error_but_detect_stalls_and_delivery_failures(){
    let mut h=Health::default();
    let sample=json!({"connection":{"at":9,"error":"private message"}});
    let run=&V::Null;
    assert!(h.change(&sample,run,10).is_none());
    assert_eq!(h.change(&sample,run,12).unwrap().error,Some("APP_FAILED"));
    let ok=json!({"connection":{"at":20}});
    assert_eq!(h.change(&ok,run,30).unwrap().error,None);
    assert_eq!(h.change(&ok,run,90021).unwrap().error,Some("TIMEOUT"));
    assert_eq!(h.change(&json!({"connection":{"at":91000}}),run,91001).unwrap().error,None);
    let stuck=json!({"threads":[{"state":"paused_delivery"}]});
    assert_eq!(h.change(&stuck,run,91002).unwrap().error,Some("APP_FAILED"));
}
