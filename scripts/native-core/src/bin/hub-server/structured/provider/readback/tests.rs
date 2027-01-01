use super::*;

#[test]
fn unicode_boundary_redaction_and_turn_isolation(){
    let mut store=Store::default();
    let raw="한🙂".repeat(LIMIT/2);
    assert_eq!(store.prune(raw.clone(),"x",true),raw);
    let pruned=store.prune(format!("{raw}synthetic-secret"),"synthetic-secret",true);
    let v:V=serde_json::from_str(&pruned).unwrap();
    assert_eq!(text(&v["preview"]).chars().count(),PREVIEW);
    let args=json!({"path":v["path"],"offset":LIMIT-1}).to_string();
    assert!(Store::default().read(&args).is_none());
    let page=store.read(&args).unwrap();
    assert!(page.contains("🙂[REDACTED_HUB_TOKEN]"));
    assert!(!page.contains("synthetic-secret"));
    assert_eq!(store.count(),1);
    for invalid in [json!({"path":"../test","offset":0}),json!({"path":v["path"],"offset":-1}),
        json!({"path":v["path"],"offset":1,"extra":true})]{
        assert!(store.read(&invalid.to_string()).is_none())
    }
}

#[test]
fn unavailable_disk_never_returns_raw_text(){
    let mut store=Store::default();
    let raw="한".repeat(LIMIT+1)+"end of raw data";
    let v:V=serde_json::from_str(&store.save(&raw,None)).unwrap();
    assert!(v["error"].is_string()&&v["path"].is_null());
    assert_eq!(text(&v["preview"]).chars().count(),PREVIEW);
    assert!(!v.to_string().contains("end of raw data"));
    assert_eq!(store.failed,1);
    let restricted=store.prune(raw,"",false);
    assert!(!restricted.contains("hub-readback")&&!restricted.contains(TOOL));
    assert_eq!(store.count(),0);
}
