use super::*;
mod summary;
pub(super) fn check(t:&V)->Result<()>{summary::check(t)}
pub(super) fn validate(value:&V)->Result<V>{
    if value.is_null(){return Ok(V::Null)}
    let mut cfg=json!({});
    settings::apply(&mut cfg,&json!({"execution":{"plan":value}})).ok_or_else(bad)?;
    Ok(cfg["execution"]["plan"].take())
}
pub(super) fn effective(p:&V,link:&V)->V{
    let stored=&link["leaderSettings"];
    let next=if stored.is_object(){stored}else if p["agent"]=="cursor"{&p["execution"]["plan"]}else{&V::Null};
    if matches!(text(&next["agent"]),"local"|"claude-api"){return next.clone()}
    let agent=next["agent"].as_str().or_else(||p["agent"].as_str()).unwrap_or("codex");
    let mut value=json!({"agent":agent});
    for k in ["account","model","effort"]{
        let mut val=text(&next[k]);
        if (k=="account"&&(val=="inherit"||!next.is_object()))||
            k!="account"&&val.is_empty()&&(next.is_object()||p["autoModel"]!=true){
            val=if p["agent"]==agent{text(&p[k])}else{""}
        }
        if k=="account"&&val==format!("__cli__:{agent}"){val=""}
        value[k]=json!(val)
    }
    if next.is_object()||p["autoModel"]!=true{
        settings::tier::inherit(&mut value,&[next,p]);
    }
    value
}
pub(super) fn summary(p:&V,link:&V,relay:bool)->V{
    let cfg=&link["leaderSettings"];
    let effective=effective(p,link);
    let fields=if relay{"agent model effort serviceTier"}else{"agent model effort serviceTier account serverId"};
    let cursor=summary::cursor();
    json!({"planApproval":true,"planEditing":true,"planSelection":true,"cursorPlan":cursor,
        "effectiveAgent":effective["agent"],"settings":cfg.is_object().then(||view::pick(cfg,fields)),
        "effectiveSettings":summary::make(&effective,relay)})
}
