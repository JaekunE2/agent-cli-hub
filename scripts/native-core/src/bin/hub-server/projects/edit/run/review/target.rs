use super::*;
mod fallback;
fn task(p:&V,t:&V)->V{
    if t["apiExecution"].is_object(){return t["apiExecution"].clone()}
    let agent=[t,p].into_iter().map(|v|text(&v["agent"])).find(|s|!s.is_empty()).unwrap_or("codex");
    let parent=rows(&p["tasks"]).iter().find(|q|q["id"]==t["parentId"]&&t["agent"]==agent&&
        (q["agent"]==agent||text(&q["agent"]).is_empty()&&p["agent"]==agent));
    let mut v=json!({"agent":agent});
    for k in ["account","model","effort"]{
        let choice=[Some(t),parent,(p["agent"]==agent).then_some(p)].into_iter().flatten()
            .filter_map(|r|r[k].as_str()).find(|s|k=="account"||!s.is_empty()).unwrap_or("");
        v[k]=json!(choice)
    }
    let last=&t["lastRun"];
    if p["autoModel"]==true&&last["autoModel"]==true&&last["selectionStale"]!=true&&last["agent"]==agent{
        for k in ["model","effort"]{v[k]=last[k].clone()}
        settings::tier::inherit(&mut v,&[last]);
    }else{
        settings::tier::inherit(&mut v,&[t,parent.unwrap_or(&V::Null),p]);
    }
    v
}
pub(super) fn list(p:&V,t:&V)->Option<Vec<V>>{
    let s=&p["reviewSettings"];
    let first=match text(&s["source"]){
        "custom"=>s["target"].clone(),
        "role"=>crate::projects::plan::harness::role("review")?,
        _=>task(p,t),
    };
    let mut candidates=vec![];
    for raw in std::iter::once(&first).chain(rows(&s["fallbacks"])){
        let mut v=settings::clean_target(raw,true)?;
        if let Some(source)=text(&v["account"]).strip_prefix("__cli__:"){
            if v["agent"]!=source{return None}
            v["account"]=json!("")
        }
        if v["account"]=="default"{v["account"]=json!("")}
        if candidates.iter().any(|other:&V|other["agent"]==v["agent"]&&other["account"]!=v["account"]){continue}
        if !candidates.contains(&v){candidates.push(v)}
    }
    Some(candidates)
}
pub(super) fn plan(p:&V,t:&V)->Option<(Vec<V>,&'static str)>{
    let s=&p["reviewSettings"];
    let mut candidates=list(p,t)?;
    let mut reason=match text(&s["source"]){"custom"=>"configured","role"=>"role",_=>"task"};
    if s["autoFallback"]==true&&fallback::add(&mut candidates){reason="low-quota"}
    Some((candidates,reason))
}
#[test]
fn api_card_and_explicit_fallback_order(){
    let local=json!({"agent":"local","serverId":"local","model":"abc","effort":"auto"});
    let other=json!({"agent":"codex","model":"gpt-x","effort":"high","account":""});
    let mut p=json!({"agent":"claude","reviewSettings":{"source":"task","fallbacks":[local,other,other]}});
    let t=json!({"apiExecution":local});
    assert_eq!(list(&p,&t).unwrap(),vec![local.clone(),other.clone()]);
    p["reviewSettings"]["source"]=json!("custom");
    p["reviewSettings"]["target"]=other.clone();
    assert_eq!(list(&p,&t).unwrap(),vec![other,local]);
}
