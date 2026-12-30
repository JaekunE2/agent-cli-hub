use super::*;
use serde_json::json;

#[test]
fn requires_a_healthy_distinct_main_hub_and_pty() {
    let body = json!({"services":{
        "hub":{"ok":true,"runtime":"rust","port":7777,"pid":101},
        "ptyHost":{"ok":true,"port":7778,"pid":102}
    }});
    let owner = capture(&body).unwrap();
    assert_eq!((owner.hub, owner.host, owner.port), (101,102,7778));
    for (service, field, value) in [
        ("hub","ok",json!(false)), ("hub","port",json!(7779)), ("hub","runtime",json!("node")),
        ("ptyHost","ok",json!(false)), ("ptyHost","pid",json!(101)), ("ptyHost","pid",Value::Null),
        ("ptyHost","port",json!(0)), ("ptyHost","port",json!(65536)), ("ptyHost","port",json!(7777)),
    ] {
        let mut changed = body.clone();
        changed["services"][service][field] = value;
        assert!(capture(&changed).is_none(), "{service}/{field}");
    }
    let ready = Some(owner);
    assert!(candidate(ready,101,false,false).is_some());
    assert!(candidate(ready,101,true,false).is_none());
    assert!(candidate(ready,101,false,true).is_none());
    assert!(candidate(ready,103,false,false).is_none());
    assert!(candidate(None,101,false,false).is_none());
}

#[test]
fn no_takeover_on_occupied_loopback_port() {
    let socket = std::net::TcpListener::bind(("127.0.0.1",0)).unwrap();
    let port = socket.local_addr().unwrap().port();
    assert!(!tauri::async_runtime::block_on(verify::is_closed(port)).unwrap());
}
