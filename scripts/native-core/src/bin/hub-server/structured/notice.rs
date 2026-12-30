use super::*;
use crate::history::policy;

pub(crate) fn ordinary(doc:&V,msg:&V)->bool{
    let direct=|v:&V|["origin","recipient","recipients","source","caller","projectReceipt","projectTask",
        "projectId","reviewServer","pendingProjectReply","taskId","delegationId","automationId"]
        .iter().all(|k|v[*k].is_null()||v[*k]=="");
    direct(doc)&&direct(msg)&&msg["role"]=="user"&&doc["projectReadOnly"]!=true&&
        msg["secret"]!=true&&msg["isSecret"]!=true&&doc["automatic"]!=true&&msg["automatic"]!=true
}
fn custom(id:&str,token:&str)->Option<String>{
    let p=policy::read()?;
    if p.hidden.contains(id)||p.owners.contains_key(id)||policy::archived()?.contains(id){return None}
    // A conversation title is normally generated from its first message.
    // Only labels explicitly stored by the user can appear on a lock screen.
    let title=policy::custom(&p.branches["titles"][id]).unwrap_or_default();
    Some(if crate::redaction::clean(title,token)==title{title.to_owned()}else{String::new()})
}

pub(crate) fn send(kind:&'static str,id:&str,agent:&str,status:&'static str,token:&str){
    if !crate::push::ready(){return}
    let Ok(rt)=tokio::runtime::Handle::try_current() else{return};
    let (id,agent,token)=(id.to_owned(),agent.to_owned(),token.to_owned());
    rt.spawn(async move{
        let key=id.clone();
        if let Ok(Some(title))=spawn_blocking(move||custom(&key,&token)).await{
            crate::push::chat(kind,&id,&agent,status,&title)
        }
    });
}

#[test]
fn ordinary_user_requests_only(){
    let msg=json!({"role":"user","text":"private prompt"});
    assert!(ordinary(&json!({}),&msg));
    for key in ["recipient","origin","projectReceipt","projectId","source","taskId"]{
        let fields=json!({(key):"other"});
        assert!(!ordinary(&fields,&msg));
        let mut other=msg.clone();other[key]=json!("other");
        assert!(!ordinary(&json!({}),&other));
    }
    assert!(!ordinary(&json!({"projectReadOnly":true}),&msg));
    assert!(!ordinary(&json!({}),&json!({"role":"assistant"})));
}
