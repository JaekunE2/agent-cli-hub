use super::*;
#[test]
fn reply_end_and_pending_progress_stay_separate(){
    let mut g=Goal::default();
    let key="1".repeat(24);
    let mut t=json!({"agent":"agy","status":"idle","smartSubmission":{"id":key,"at":15},
        "startedAt":10,"lastOutputAt":60,"lastInputAt":15});
    let e=json!({"type":"PLANNER_RESPONSE","status":"DONE","source":"MODEL","tool_calls":[]});
    let send=format!("work [Hub SMART {key}]");
    g.transcript("agy",&V::Null,"user",&send,&json!(20));
    let mark=format!("[[HUB_PROGRESS|{key}|35|[Build] started]]");
    g.transcript("agy",&e,"assistant",&mark,&json!(35));
    assert_eq!(g.agy_report,Some(35));
    let status=|g:&Goal,t:&V,now|g.live_view("session",t,now).unwrap()["status"].clone();
    assert_eq!(status(&g,&t,30000),"running");
    t["smartSubmission"]["attempts"]=3.into();
    assert_eq!(status(&g,&t,30000),"unverified");
    g.transcript("agy",&V::Null,"user",&send,&json!(42));
    assert_eq!(g.agy_report,None);
    g.transcript("agy",&e,"assistant","answer",&json!(55));
    assert_eq!(status(&g,&t,2000),"running");
    assert_eq!(status(&g,&t,4000),"unverified");
    assert_eq!(g.view("session").unwrap()["history"].as_array().unwrap().len(),1);
    for k in ["restoring","needsInput","turnActive","startupHandling","turnAborted"]{
        let mut blocked=t.clone();blocked[k]=true.into();
        assert_eq!(status(&g,&blocked,30000),"running")
    }
    t["smartSubmission"]["id"]="other".into();
    assert_eq!(status(&g,&t,30000),"running");
}
