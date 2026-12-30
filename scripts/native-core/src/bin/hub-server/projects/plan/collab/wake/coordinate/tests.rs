use super::*;
#[test]
fn only_completed_owners_release_unstarted_claims(){
    let p=json!({"id":"p","autopilot":true,"tasks":[
        {"id":"one","stage":"done","reviewStatus":"approved","lastSessionId":"old"},
        {"id":"two","stage":"planned"},{"id":"three","stage":"planned"},
        {"id":"four","stage":"doing","lastSessionId":"busy"}]});
    let mut b=json!({"team":{"since":1,"sessions":{}},"messages":[
        {"id":"q","createdAt":20,"from":{"sessionId":"live"},"to":{"sessionId":"absent"},
            "kind":"question","status":"delivered","taskId":"three"}],
        "claims":{"two":{"id":"a","claimedAt":5,"taskId":"two","sessionId":"old"},
            "three":{"id":"b","claimedAt":5,"taskId":"three","sessionId":"busy"}},
        "jointReviews":[],"claimHistory":[]});
    let mut c=Room{p:&p,b:&mut b,terms:&[],people:vec![],remote:false,at:100_000};
    assert_eq!(update(&mut c).unwrap(),(true,false));
    assert_eq!(update(&mut c).unwrap(),(false,false));
    assert_eq!(c.b["claims"]["three"]["sessionId"],"busy");
    assert!(c.b["claims"]["two"].is_null());
    assert_eq!(rows(&c.b["claimHistory"]).len(),1);
    assert_eq!(rows(&c.b["jointReviews"]).len(),2);
    assert_eq!(c.b["jointReviews"][0]["status"],"escalated");
}
