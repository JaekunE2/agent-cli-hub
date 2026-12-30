use super::*;
#[test]
fn profile_choice_is_saved_and_scoped(){
    let dir=tempfile::tempdir().unwrap();
    *TEST_ROOT.lock().unwrap()=Some(dir.path().to_owned());
    let user=dir.path().join("user");
    fs::create_dir(&user).unwrap();
    let p=user.join(".codex-fixture");
    fs::create_dir(&p).unwrap();
    let value=json!({"action":"upsert","label":"Fixture","codexHome":p,"defaultDotId":"test-1","setDefault":true});
    let v=profiles::change(&value).unwrap();
    assert_eq!(v["defaultProfileId"],"fixture");
    assert!(profiles::choose(&json!({})).is_err());
    fs::write(p.join("auth.json"),b"fixture file only").unwrap();
    let chosen=profiles::choose(&json!({})).unwrap();
    assert_eq!(chosen["defaultDotId"],"test-1");
    assert!(profiles::choose(&json!({"codexHome":"../other"})).is_err());
    assert!(profiles::change(&json!({"action":"set-default","id":"fixture","codexHome":"danger"})).is_err());
    let app=file("apps.json").unwrap();
    app.save(&json!({"apps":[{"id":"ai-relay","actions":[{"id":"start","kind":"command","cmd":"node launch.mjs"}]}]})).unwrap();
    let cfg=relay::recovery::serve(&json!({"enabled":true}),true).unwrap();
    assert_eq!(cfg["changed"],false);
    fs::write(p.join("auth.json"),b"fixture file modified").unwrap();
    let cfg=relay::recovery::serve(&V::Null,false).unwrap();
    assert_eq!(cfg["changed"],true);
    let cfg=relay::recovery::serve(&json!({"enabled":false}),true).unwrap();
    assert_eq!(cfg["enabled"],false);
    let out=profiles::change(&json!({"action":"delete","id":"fixture"})).unwrap();
    assert_eq!(out["defaultProfileId"],"");
    assert!(!out.to_string().contains("fixture file only"));
    state::verify();
    *TEST_ROOT.lock().unwrap()=None;
}
