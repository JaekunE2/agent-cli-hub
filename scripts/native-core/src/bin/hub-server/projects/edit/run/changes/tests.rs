use super::*;
use std::fs;
#[test]
fn exact_user_turn_and_session_are_required(){
    let dir=tempfile::Builder::new().prefix("hub-reply-bound-").tempdir().unwrap();
    let cwd=dir.path().to_str().unwrap();
    let run=|a:&[&str]|crate::git_review::forge_git(cwd,a).unwrap();
    run(&["init","--quiet","--template="]);
    run(&["config","core.autocrlf","false"]);
    fs::write(dir.path().join("sample.txt"),"old\n").unwrap();
    run(&["add","--","sample.txt"]);
    let mut t=json!({"lastSessionId":"sid","lastRun":{"termId":"33","startedAt":123}});
    let term=json!({"id":"33","startedAt":123,"agent":"codex","sessionId":"sid"});
    let id="a".repeat(32);
    let user=json!({"type":"response_item","timestamp":"2024-01-01T00:00:00Z","payload":{
        "type":"message","role":"user","content":[{"type":"input_text","text":"my answer"}]}}).to_string();
    let answer=json!({"ts":"2024-01-01T00:00:01Z","text":"complete","role":"assistant"});
    let hold=|prompt:&str|{
        let e=Entry{session:"sid".into(),request:id.clone(),prompt:fingerprint(prompt),at:now(),
            capture:git::begin(cwd).unwrap()};
        JOBS.lock().unwrap().insert(key(&term).unwrap(),e);
    };
    let stamp=chrono::Utc::now()+chrono::Duration::seconds(60);
    let wire=user.replace("2024-01-01T00:00:00Z",&stamp.to_rfc3339());
    let mut a=answer;
    a["ts"]=json!((stamp+chrono::Duration::seconds(1)).to_rfc3339());
    hold("other request");
    assert!(finish(&term,&a,[wire.as_bytes()].into_iter()).is_none());
    hold("my answer");
    fs::write(dir.path().join("sample.txt"),"new\n").unwrap();
    let pair=finish(&term,&a,[wire.as_bytes()].into_iter()).unwrap();
    let event=json!({"replyChanges":pair});
    assert!(attach(&mut t,&event));
    assert!(!attach(&mut t,&event));
    assert_eq!(identify(&t,&a),id);
    let q=Params::from([("requestId".into(),id),("sessionId".into(),"sid".into()),("termId".into(),"33".into())]);
    let p=json!({"cwd":cwd});
    assert!(read(&p,&t,"other",&q,"").is_none());
    assert_eq!(read(&p,&t,"sid",&q,"").unwrap()["files"],json!(["sample.txt"]));
    t["lastRun"]["startedAt"]=json!(321);
    assert!(read(&p,&t,"sid",&q,"").is_none());
}
