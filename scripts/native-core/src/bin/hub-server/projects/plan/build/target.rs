use super::*;
pub(super) fn account(p:&V)->&str{
    let account=text(&p["account"]);
    if account==format!("__cli__:{}",text(&p["agent"])){""}else{account}
}
pub(super) fn inherit(p:&V,t:&V)->bool{
    !t["apiExecution"].is_object()&&(text(&t["agent"]).is_empty()||t["agent"]==p["agent"])&&
        (t["account"].is_null()||account(t)==account(p))&&
        text(&t["model"]).is_empty()&&text(&t["effort"]).is_empty()
}
pub(super) fn select(p:&V,t:&V,b:&V,remote:bool)->Result<V>{
    let mut cfg=json!({});
    if !remote&&t.is_null(){settings::apply(&mut cfg,b).ok_or_else(bad)?;}
    let configured=cfg["execution"].get("plan").unwrap_or(&p["execution"]["plan"]);
    if configured.is_object(){return Ok(configured.clone())}
    if t["apiExecution"].is_object(){return Ok(t["apiExecution"].clone())}
    let input=if remote{&V::Null}else{b};
    let agent=[input,t,p].into_iter().map(|v|text(&v["agent"])).find(|s|!s.is_empty()).unwrap_or("codex");
    if matches!(agent,"local"|"claude-api"){return settings::api(input).ok_or_else(bad)}
    if !matches!(agent,"codex"|"agy"|"claude"|"cursor"){return Err(bad())}
    let mut target=json!({"agent":agent});
    for k in ["account","model","effort"]{
        let parent=(p["agent"]==agent).then_some(p);
        let value=[Some(input),Some(t),parent].into_iter().flatten().find_map(|v|{
            v[k].as_str().filter(|s|k=="account"||!s.is_empty()||std::ptr::eq(v,input))
        }).unwrap_or("");
        target[k]=json!(value)
    }
    target["account"]=json!(account(&target));
    if p["autoModel"]==true&&inherit(p,t)&&agent==p["agent"]&&account(&target)==account(p)&&
        (t.is_null()||text(&input["model"]).is_empty()&&text(&input["effort"]).is_empty()){
        target["model"]=json!("");target["effort"]=json!("");
    }else{
        settings::tier::inherit(&mut target,&[input,t,p]);
    }
    if agent=="cursor"&&(!account(&target).is_empty()||target["effort"]!=""){return Err(bad())}
    let mut clean=json!({"agent":agent});
    settings::choice(&mut clean,&target,false).ok_or_else(bad)?;
    Ok(clean)
}
