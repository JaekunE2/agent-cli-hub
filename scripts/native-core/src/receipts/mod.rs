use serde_json::{json,Value as V};
use std::collections::{HashMap,HashSet};
mod update;
mod validate;
pub fn ts(v:&V)->u64{v.as_u64().filter(|n|*n<=9007199254740991).unwrap_or(0)}
fn sid(t:&V)->&str{t["sessionId"].as_str().unwrap_or("")}
fn id(t:&V)->String{
    t["id"].as_str().map(|v|v.trim().to_string()).or_else(||t["id"].as_u64().map(|v|v.to_string())).unwrap_or_default()
}
fn valid(s:&str)->bool{
    (8..=100).contains(&s.len())&&s.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_'||b==b'-')
}
fn key(t:&V)->String{
    if valid(sid(t)){format!("sid:{}",sid(t))}else{format!("term:{}",id(t))}
}
fn done(t:&V)->u64{
    let end=ts(&t["turnEndedAt"]);
    if end>0{end}else{ts(&t["lastOutputAt"])}
}
fn agent(t:&V)->bool{
    t["exited"].is_null()&&matches!(t["agent"].as_str(),Some("claude"|"codex"|"agy"))
}
fn completed(t:&V)->bool{
    agent(t)&&(t["status"]=="idle"||t["observedTurn"]=="done")&&t["needsInput"]!=true&&
    t["turnActive"]!=true&&ts(&t["queuedChatCount"])==0&&(t["turnAborted"]!=true||t["observedTurn"]=="done")&&
    ts(&t["turnStoppedAt"])<ts(&t["lastInputAt"])&&t["startupBlock"].as_str().unwrap_or("").is_empty()&&
    ts(&t["lastInputAt"])>0&&done(t)>ts(&t["startedAt"]).max(ts(&t["lastInputAt"]))
}
pub fn decorate(map:&V,t:&mut V){
    if !agent(t){return}
    let k=key(t);
    let seen=ts(&map[&k]).max(ts(&t["startedAt"]));
    let manual=completed(t)&&ts(&map[format!("unread:{k}")])==done(t);
    t["seenAt"]=json!(seen);
    t["manualUnread"]=json!(manual);
    t["unreadDone"]=json!(completed(t)&&(manual||done(t)>seen));
}
pub fn apply(old:&V,terms:&[V],b:&V,manual:bool,now:u64)->Result<(V,V),u16>{
    let index=terms.iter().map(|t|(id(t),t)).collect::<HashMap<_,_>>();
    let event=validate::request(&index,b,manual,now)?;
    Ok((update::merge(old,terms,&event),event))
}
