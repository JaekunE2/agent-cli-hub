use super::*;
#[test]
fn adapter_input_matches_cli_paste_contract(){
    let send=|name:&str,s:&str|text(&json!({"text":s,"submit":true}),&Default::default(),name);
    assert_eq!(send("codex","hello"),"\x1b[200~hello\x1b[201~\r");
    assert_eq!(send("codex","/status"),"/status\r");
    for cli in ["claude","agy","cursor"]{
        assert_eq!(send(cli,"short"),"short\r");
        assert_eq!(send(cli,"a\nb"),"\x1b[200~a\nb\x1b[201~\r");
        assert_eq!(send(cli,&"a".repeat(81)).starts_with('\x1b'),cli!="cursor");
    }
}

#[test]
fn speed_wire_has_no_smart_or_bracketed_paste(){
    for command in ["/fast","/ultrafast","/fast off"]{
        let b=json!({"text":command,"submit":true,"_suffix":" SMART","queueIfBusy":true});
        assert!(speed_command(&b));
        assert_eq!(text(&b,&Default::default(),"codex"),format!("{command}\r"));
    }
    assert!(!speed_command(&json!({"text":"please /fast"})));
}

#[test]
fn speed_override_follows_explicit_intent(){
    let mut m=json!({"serviceTier":"fast"});
    for (input,expected) in [("/fast off","default"),("/fast status","default"),("/fast on","fast")]{
        let b=json!({"text":input});
        assert!(speed_command(&b));remember_speed(&mut m,&b);
        assert_eq!(m["serviceTier"],expected);
    }
    remember_speed(&mut m,&json!({"text":"/fast"}));
    assert!(!m.as_object().unwrap().contains_key("serviceTier"));
}
