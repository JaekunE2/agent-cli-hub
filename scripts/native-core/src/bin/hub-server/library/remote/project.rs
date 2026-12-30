use super::*;
pub(crate) async fn bind(h:&Hub,b:&mut Value)->bool{
    if b.is_null(){return true}
    if !matches!(text(&b["action"]),"list"|"read"|"save"|"remove"|"auto")||
        ["cwd","root","parent","path","env"].iter().any(|k|b.get(*k).is_some())||
        redact(b,&h.auth.token){return false}
    let sid=text(&b["sessionId"]);
    if !crate::history::files::valid(sid){return false}
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{return false};
    let mut exact=terms.iter().filter(|t|t["sessionId"]==sid&&t["exited"].is_null()&&
        t["hibernation"]!=true&&t["cwd"].is_string());
    let Some(t)=exact.next()else{return false};
    if exact.next().is_some(){return false}
    b["cwd"]=t["cwd"].clone();
    true
}
