use super::*;
mod peer;

#[test]
fn accepts_only_an_installed_local_team(){
    let app=json!({"id":"ai-relay","aiRelay":true,"storeApp":true,"url":"http://127.0.0.1:4792/"});
    let mut alias=app.clone();
    alias["id"]=json!("store-001");
    assert!(registered(&[app.clone()]));
    assert!(registered(&[alias.clone()]));
    for (field,value) in [("url",json!("http://127.0.0.1:43890/")),("url",json!("http://localhost:4792/")),
        ("url",json!("http://127.0.0.1:4792/test")),("storeApp",json!(false)),("enabled",json!(false)),("aiRelay",json!(false))]{
        let mut other=app.clone();
        other[field]=value;
        assert!(!registered(&[other,alias.clone()]));
    }
}

#[test]
fn rejects_unscoped_or_unbounded_operations(){
    for action in ["integrated","mission","direct"]{
        assert!(input(&json!({"action":action,"value":{}})).is_ok())
    }
    for b in [json!({"action":"state","value":{}}),json!({"action":"integrated","value":null}),
        json!({"action":"direct","value":{},"url":"other"}),json!({"action":"mission","value":{"x":"a".repeat(60_001)}})]{
        assert!(input(&b).is_err())
    }
}

#[test]
fn frame_serves_only_the_named_team_routes(){
    let uri=|path:&str|format!("/api/webapps/ai-relay/view/{path}").parse::<Uri>().unwrap();
    for path in ["?integrated&compact=1","?duet=&theme=dark","?grok","?bird=&theme=light","client.js","integrated.css"]{
        assert!(assets::asset(&uri(path)).is_some());
    }
    for path in ["","?settings","?integrated&bird","?integrated&url=x","?integrated==","?muse","http.mjs","api","team.js","other.js"]{
        assert!(assets::asset(&uri(path)).is_none());
    }
}
