use super::*;
fn valid(m:&V)->bool{
    let r=&m["remoteRun"];
    m["agent"]==r["cli"]&&matches!(m["agent"].as_str(),Some("claude"|"codex"))&&
    r["serverIdentity"].is_string()&&r["hostId"].is_string()&&
    ["projectTask","operator","sessionId","accountId","parentTermId","workspaceFolders","hibernation"]
        .iter().all(|k|m[*k].is_null())
}
fn system_ssh(cmd:&V)->bool{
    use std::path::{Path,PathBuf};
    #[cfg(windows)]let expected=std::env::var_os("SystemRoot").map(|root|PathBuf::from(root).join("System32/OpenSSH/ssh.exe"));
    #[cfg(not(windows))]let expected=Some(PathBuf::from("/usr/bin/ssh"));
    cmd.as_str().is_some_and(|s|Some(Path::new(s))==expected.as_deref())
}
pub(super) fn start(host:&Host,s:&mut State,term:V)->Reply{
    let Some(id)=term["id"].as_str().map(str::to_owned)else{return fail()};
    let m=&term["meta"];
    if !valid(m)||!find::allowed(&id,m)||!system_ssh(&term["cmd"])||!term["env"].is_object()||
        s.terms.contains_key(&id)||!term["projectPrompt"].is_null(){return fail()}
    let r=&m["remoteRun"];
    if let Some(prior)=term.get("priorRemote"){
        let Some(t)=prior["id"].as_str().and_then(|i|s.terms.get(i))else{return fail()};
        if prior["startedAt"]!=t.started||t.exited.is_none()||t.meta["remoteRun"]!=*r||
           !valid(&t.meta)||!r["tmuxSession"].as_str().is_some_and(|v|!v.is_empty()){return fail()}
    }
    for t in s.terms.values(){
        if m["launchStamp"].is_string()&&m["launchStamp"]==t.meta["launchStamp"]||
            t.exited.is_none()&&t.meta["remoteRun"]==*r&&r["tmuxSession"]!=""{
            return show(t,true)
        }
    }
    let (status,_)=host.handle(s,"/spawn",term);
    if status!=200{return fail()}
    let result=show(&s.terms[&id],false);
    if result.0!=200{return (503,json!({"ok":false,"delivery":"unconfirmed"}))}
    result
}
pub(super) fn display_allowed(meta:&V)->bool{meta["remoteRun"].is_null()||valid(meta)}
