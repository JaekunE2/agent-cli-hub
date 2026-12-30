use super::*;
#[test]
fn status_never_quotes_terminal_data(){
    for (line,want) in [("error HTTP 429 private","rate_limit"),("Usage limit reached","rate_limit"),
        ("99% used","context_full"),("context window exceeded","context_full"),("Please log in","auth")]{
        let signal=reason(&[line.to_owned()]);
        let (code,title,hint)=label(&json!({"status":"idle"}),signal).unwrap();
        assert_eq!(code,want);
        assert!(!title.contains("private")&&!hint.contains("private"));
        assert!(label(&json!({"status":"busy"}),signal).is_none());
    }
    assert_eq!(reason(&["› explain quota exceeded".into(),"99% context left".into()]),"");
    assert_eq!(label(&json!({"status":"idle","turnStoppedAt":9}),"").unwrap().0,"aborted");
    assert_eq!(label(&json!({"needsInput":true,"lastInputAt":10}),"fail").unwrap().0,"test_fail");
    assert_eq!(label(&json!({"responseKind":"approval"}),"rate").unwrap().0,"approval");
    assert!(label(&json!({"exited":0}),"auth").is_none());
}

