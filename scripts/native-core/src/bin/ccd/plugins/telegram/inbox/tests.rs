use super::*;

#[test]
fn private_chat_and_named_session_allowlist_only(){
    let users=[7].into_iter().collect::<HashSet<_>>();
    let from=json!({"id":7});
    let mut msg=json!({"chat":{"type":"private","id":7}});
    assert_eq!(private(&msg,&from,&users),Some(7));
    assert_eq!(private(&msg,&json!({"id":8}),&users),None);
    assert_eq!(private(&msg,&json!({"id":7,"is_bot":true}),&users),None);
    msg["chat"]["id"]=json!(8);
    assert_eq!(private(&msg,&from,&users),None);
    msg["chat"]["type"]=json!("group");
    msg["chat"]["id"]=json!(7);
    assert_eq!(private(&msg,&from,&users),None);
    let terms=[json!({"id":"2","sessionId":"mine","agent":"codex","sessionName":"ok","cwd":"internal"}),
        json!({"id":"3","sessionId":"other","sessionName":"hidden"})];
    let s=summary::scoped(&terms,&["mine".into()],"");
    assert!(s.contains("t:2")&&!s.contains("internal")&&!s.contains("hidden"));
    assert!(!summary::scoped(&terms,&[],"").contains("t:"));
    assert!(!COMMANDS.iter().any(|op|matches!(*op,"/to"|"/switch"|"/upload")));
}
