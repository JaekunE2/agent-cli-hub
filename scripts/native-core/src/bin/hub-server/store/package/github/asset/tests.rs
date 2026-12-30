use super::*;

#[test]
fn private_authorization_is_used_once() {
    let meta = json!({"url":"https://api.github.com/repos/Acme/app/releases/assets/7"});
    let start = route::start(&meta,"acme/app",true).unwrap();
    let mut credential = Some("synthetic".to_owned());
    let first = request(start.clone(), &mut credential).unwrap().build().unwrap();
    assert!(first.headers().contains_key("authorization"));
    assert!(credential.is_none());
    for host in ["release-assets.githubusercontent.com","objects.githubusercontent.com"] {
        let next = route::next(&start, &format!("https://{host}/file.zip")).unwrap();
        let req = request(next, &mut credential).unwrap().build().unwrap();
        assert!(!req.headers().contains_key("authorization"));
    }
}

#[test]
fn reject_untrusted_addresses() {
    let meta = json!({"browser_download_url":"https://github.com/acme/app/releases/download/v1/demo.zip"});
    let start = route::start(&meta,"acme/app",false).unwrap();
    assert!(route::start(&meta,"acme/other",false).is_err());
    assert!(route::start(&meta,"acme/app",true).is_err());
    for invalid in ["http://objects.githubusercontent.com/x","https://objects.githubusercontent.com:444/x",
        "https://objects.githubusercontent.com.example.org/x","https://u@objects.githubusercontent.com/x",
        "https://api.github.com/repos/acme/app/releases/assets/7","/local",""] {
        assert!(route::next(&start,invalid).is_err());
    }
    for invalid in ["https://api.github.com/repos/acme/app/releases/assets/7/extra",
        "https://api.github.com/repos/other/app/releases/assets/7",
        "https://user@api.github.com/repos/acme/app/releases/assets/7"] {
        assert!(route::start(&json!({"url":invalid}),"acme/app",true).is_err());
    }
}
