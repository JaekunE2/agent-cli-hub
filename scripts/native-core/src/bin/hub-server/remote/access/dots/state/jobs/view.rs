use super::*;
fn evidence<'a>(key:&str,a:&'a[V])->Option<(bool,Option<&'a str>)>{
    let marker=format!("[Hub 작업 {key}]");
    let i=a.iter().position(|v|v["role"]=="user"&&text(&v["text"]).starts_with(&marker))?;
    let rest=&a[i+1..];
    let end=rest.iter().position(|v|v["role"]=="user");
    let reply=rest[..end.unwrap_or(rest.len())].iter().rev().find_map(|v|{
        let s=text(&v["text"]).trim();
        (v["role"]=="assistant"&&!s.is_empty()&&!s.starts_with('⚙')).then_some(s)
    });
    Some((end.is_some(),reply))
}
pub(in crate::remote::access) fn summary(j:&V,t:&V)->V{
    let sid=text(&t["sessionId"]);
    let mut out=json!({"id":j["id"],"termId":id(t),"state":"uncertain"});
    let blocked=t["needsInput"]==true||t["startupBlock"].is_object()||t["responseKind"].is_string();
    let queued=t["queuedChatCount"].as_u64().unwrap_or(0)>0;
    let idle=t["status"]=="idle"&&!blocked&&!queued&&t["restoring"]!=true;
    if blocked{out["state"]="input".into()}
    else if queued||t["restoring"]==true||j["submitted"]==true&&now().saturating_sub(j["at"].as_u64().unwrap_or(0))<15000{
        out["state"]="queued".into()
    }
    if sid.is_empty(){return out}
    let q=HashMap::from([("id".into(),sid.to_owned()),("limit".into(),"60".into())]);
    if let Some(doc)=crate::history::transcript::read(&q,true).filter(|d|d["hidden"]!=true){
        if let Some((next,reply))=evidence(text(&j["id"]),rows(&doc["messages"])){
            if let Some(s)=reply.filter(|_|next||idle){
                out["state"]="completed".into();
                out["sessionId"]=sid.into();
                out["summary"]=s.chars().take(3000).collect::<String>().into()
            }else if !next&&!blocked{out["state"]="running".into()}
        }
    }
    out
}
#[cfg(test)]#[test]fn answer_ends_at_next_user_turn(){
    let a=json!([{"role":"user","text":"[Hub 작업 k]\nrequest"},{"role":"assistant","text":"answer"},
        {"role":"user","text":"next"},{"role":"assistant","text":"other"}]);
    assert_eq!(evidence("k",rows(&a)),Some((true,Some("answer"))));
    assert_eq!(evidence("other",rows(&a)),None)
}
