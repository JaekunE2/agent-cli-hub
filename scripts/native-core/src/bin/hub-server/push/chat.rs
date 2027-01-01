use super::*;
fn build(kind:&str,id:&str,agent:&str,status:&str,title:&str)->Option<V>{
    if !matches!(kind,"structured"|"gemini"|"recent")||
        !matches!(status,"waiting"|"done"|"failed"|"stopped")||id.is_empty()||id.len()>200||
        !id.bytes().all(|c|c.is_ascii_alphanumeric()||b"._-".contains(&c)){return None}
    let mut event=json!({"target":format!("{kind}:{id}"),"status":status});
    if matches!(agent,"claude"|"codex"|"agy"|"cursor"|"gemini"|"local"){event["agent"]=json!(agent)}
    if let Some(label)=observe::title(title){event["title"]=json!(label)}
    Some(event)
}
pub(crate) fn chat(kind:&str,id:&str,agent:&str,status:&str,title:&str){
    let Some(s)=INSTANCE.get()else{return};
    if s.data.lock().is_ok_and(|v|v.devices.is_empty()){return}
    let Some(event)=build(kind,id,agent,status,title)else{return};
    if tokio::runtime::Handle::try_current().is_ok(){dispatch::notify(s,event,&[])}
}
#[test]
fn only_scoped_chat_events_and_safe_titles(){
    assert_eq!(build("structured","chat-a","codex","waiting","문서 정리").unwrap(),
        json!({"agent":"codex","target":"structured:chat-a","status":"waiting","title":"문서 정리"}));
    assert_eq!(build("gemini","gid","unknown","done","C:\\folder\\input").unwrap(),
        json!({"target":"gemini:gid","status":"done"}));
    assert!(build("term","7","codex","done","").is_none());
    assert!(build("recent","a:b","codex","done","").is_none());
    assert!(build("structured","ok","local","working","").is_none());
}
