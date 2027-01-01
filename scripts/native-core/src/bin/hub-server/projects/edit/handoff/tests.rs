use super::*;

#[test]
fn only_verified_events_advance_the_current_automatic_run(){
    let mut t=json!({"stage":"planned"});
    plan(&mut t,true);
    let waiting=t["handoff"].clone();
    plan(&mut t,true);
    assert_eq!(t["handoff"],waiting);
    plan(&mut t,false);
    assert!(t.get("handoff").is_none());
    plan(&mut t,true);
    t["lastRun"]=json!({"runId":"a","automatic":true,"startedAt":now()});
    accepted(&mut t,true,false);
    assert_eq!(t["handoff"]["history"][1]["phase"],"delivered");
    assert_eq!(rows(&t["handoff"]["history"]).len(),2);
    t["lastRun"]["runId"]=json!("unrelated");
    received(&mut t);
    assert_eq!(rows(&t["handoff"]["history"]).len(),2);
    t["lastRun"]["runId"]=json!("a");
    confirm(&mut t);
    confirm(&mut t);
    assert_eq!(rows(&t["handoff"]["history"]).len(),3);
    received(&mut t);
    let end=t["handoff"].clone();
    confirm(&mut t);
    received(&mut t);
    assert_eq!(t["handoff"],end);
    let h=rows(&end["history"]);
    assert_eq!(h.iter().map(|r|text(&r["phase"])).collect::<Vec<_>>(),STEPS);
    assert!(h.windows(2).all(|r|r[0]["at"].as_u64()<=r[1]["at"].as_u64()));
    t["lastRun"]=json!({"runId":"manual","startedAt":now()});
    accepted(&mut t,true,true);
    received(&mut t);
    assert!(t.get("handoff").is_none());
}

#[test]
fn binding_before_launch_and_unconfirmed_recovery_stay_distinct(){
    let mut t=json!({"lastRun":{"automatic":true,"runId":"auto","startedAt":5,"at":4}});
    accepted(&mut t,false,false);
    assert_eq!(rows(&t["handoff"]["history"]).len(),1);
    accepted(&mut t,true,true);
    assert_eq!(rows(&t["handoff"]["history"]).len(),3);
    assert_eq!(t["handoff"]["history"][2]["phase"],"confirmed");
}
