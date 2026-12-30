use super::*;

#[test]
fn package_cannot_bind_sessions_or_enable_schedules(){
    let root=std::env::current_dir().unwrap();
    let raw=json!({"id":"source","name":"한글","env":{"SKIP":"1"},"secretRefs":["x"],
        "schedule":{"enabled":true},"session":{"autoMatchCwd":true,"pinnedSessionId":"a"},
        "type":"url","entryUrl":"http://127.0.0.1:{{PORT}}/",
        "settings":[{"key":"PORT","type":"number","required":true,"default":"8080"}]});
    let app=normalize(&raw,&root,"loc-new").unwrap();
    assert_eq!(app["id"],"loc-new");
    assert_eq!(app["env"],json!({}));
    assert_eq!(app["secretRefs"],json!([]));
    assert_eq!(app["schedule"]["enabled"],false);
    assert_eq!(app["session"]["pinnedSessionId"],"");
    assert_eq!(app["session"]["autoMatchCwd"],false);
    assert_eq!(accept(&app,&json!({"UNKNOWN":"unused"})).unwrap(),json!({"PORT":"8080"}));
    for value in ["","12\n34","99999","bad"]{
        assert!(accept(&app,&json!({"PORT":value})).is_err());
    }
    for (k,v) in [("id",json!("BAD")),("hubPlugin",json!("../other")),("outputs",json!({"dataDir":"../data"})),
        ("actions",json!([{"id":"a"},{"id":"a"}])),("settings",json!([{"key":"X"}]))]{
        let mut copy=raw.clone();copy[k]=v;
        assert!(normalize(&copy,&root,"loc-new").is_err());
    }
}

#[test]
fn only_declared_settings_and_no_unverified_account(){
    let raw=json!({"settings":[{"key":"CLI","type":"select","default":"codex","options":[{"value":"codex"},{"value":"agy"}]},
        {"key":"ACCOUNT","type":"cli-account","cliSetting":"CLI"},{"key":"DIR","type":"path","required":true,"default":"{{APP_DIR}}"}]});
    let app=json!({"settings":settings::normalize(&raw["settings"]).unwrap()});
    assert!(accept(&app,&json!({})).is_ok());
    for input in [json!({"CLI":"unknown"}),json!({"ACCOUNT":"x"}),json!({"DIR":"{{UNKNOWN}}"})]{
        assert!(accept(&app,&input).is_err());
    }
}
