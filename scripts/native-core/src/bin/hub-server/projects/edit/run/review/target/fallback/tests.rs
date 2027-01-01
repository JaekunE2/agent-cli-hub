use super::*;

#[test]
fn lane_preserves_account_effort_and_explicit_order(){
    let first=json!({"agent":"codex","account":"primary","model":"alpha","effort":"high"});
    let disallowed=json!({"agent":"codex","account":"other","model":"bravo","effort":"low"});
    let other=json!({"agent":"claude","account":"","model":"opus","effort":"medium"});
    let p=json!({"reviewSettings":{"source":"custom","target":first,"fallbacks":[disallowed,other,other]}});
    let mut list=super::super::list(&p,&V::Null).unwrap();
    assert_eq!(list,vec![first,other]);
    extend(&mut list,["beta@high","drop@low","gamma@high","none@high","unknown@high"]
        .map(String::from).into(),&json!({"beta":4,"drop":99,"gamma":70,"none":0}));
    assert_eq!(list.len(),4);
    let lane=chain(&list);
    assert_eq!(lane.next_fallback(0).unwrap().cli,"claude");
    assert_eq!(lane.next_fallback(1).unwrap().model,"gamma");
    assert_eq!(lane.next_fallback(2).unwrap().reasoning_effort.as_deref(),Some("high"));
    assert!(list[2..].iter().all(|t|t["account"]=="primary"));
}

#[test]
fn only_observed_low_quota_promotes_an_available_model(){
    let first=json!({"agent":"codex","account":"same","model":"alpha","effort":"medium"});
    for (left,expected) in [(json!({"alpha":5,"beta":9}),true),(json!({"alpha":6,"beta":9}),false),
        (json!({"beta":30}),false),(json!({"alpha":0,"beta":5}),false)]{
        let mut list=vec![first.clone()];
        assert_eq!(extend(&mut list,vec!["beta@medium".to_owned()],&left),expected);
        assert_eq!(list[0]["model"],if expected{"beta"}else{"alpha"});
        assert!(list.iter().all(|v|v["account"]=="same"&&v["effort"]=="medium"));
    }
}
