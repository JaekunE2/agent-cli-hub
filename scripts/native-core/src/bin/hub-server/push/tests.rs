use super::*;
use super::api::actions::change;
mod events;
mod interop;

pub(super) fn device()->V{
    let id=wire::Identity::open(None).unwrap();
    json!({"endpoint":"https://fcm.googleapis.com/test-device",
        "keys":{"auth":"AAAAAAAAAAAAAAAAAAAAAA","p256dh":id.public}})
}
#[test]
fn keep_existing_subscription_and_reject_stale_changes(){
    let dir=tempfile::tempdir().unwrap();
    let path=dir.path().join("push.json");
    let s=Service::open(path.clone()).unwrap();
    let d=device();
    let request=|action:&str|json!({"action":action,"subscription":d,"publicKey":s.signer.public});
    let mut wrong=request("subscribe");
    wrong["publicKey"]=json!("other");
    assert_eq!(change(&s,wrong).unwrap_err().0,Code::CONFLICT);
    assert!(!path.exists());
    let add=request("subscribe");
    assert!(change(&s,add.clone()).unwrap()["enabled"]==true);
    assert!(change(&s,add).unwrap()["enabled"]==true&&s.devices().len()==1);
    let restored=Service::open(path.clone()).unwrap();
    assert!(restored.signer.public==s.signer.public);
    assert!(change(&restored,request("status")).unwrap()["enabled"]==true);
    assert!(change(&restored,request("test")).is_ok());
    assert_eq!(change(&restored,request("test")).unwrap_err().0,Code::TOO_MANY_REQUESTS);
    assert!(change(&restored,request("unsubscribe")).unwrap()["enabled"]==false);
    assert!(change(&s,request("unsubscribe")).is_err());
    assert!(Service::open(path.clone()).unwrap().devices().is_empty());
    std::fs::write(&path,"{}").unwrap();
    assert!(Service::open(path.clone()).is_none());
    assert_eq!(std::fs::read_to_string(path).unwrap(),"{}");
}
#[test]
fn only_authorized_service_origins_and_valid_subscriptions(){
    let mut d=device();
    assert!(store::validate(&d).is_some());
    for url in ["http://fcm.googleapis.com/test","https://fcm.googleapis.com.example.org/a",
        "https://web.push.apple.com/a#fragment","https://localhost/x","https://fcm.googleapis.com:8443/test"]{
        d["endpoint"]=url.into();
        assert!(store::validate(&d).is_none())
    }
    d["endpoint"]="https://updates.push.services.mozilla.com/a".into();
    assert!(store::validate(&d).is_some());
    d["keys"]["p256dh"]=json!("bad");
    assert!(store::validate(&d).is_none());
}
