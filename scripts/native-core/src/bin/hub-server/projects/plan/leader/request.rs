use super::*;
pub(super) struct Pending{pub project:atomic::Project,pub turn:V,pub plan_first:bool}
pub(super) enum Action{Return(V),Generate(Pending)}
pub(super) fn open(h:&Hub,mut b:V,put:bool,relay:bool)->Result<Action>{
    let mut project=atomic::Project::read(text(&b["projectId"]))?;
    if put{
        let cfg=config::validate(b.get("settings").ok_or_else(bad)?)?;
        if clean(&cfg.to_string(),&h.auth.token)!=cfg.to_string(){return Err(bad())}
        project.link["leaderSettings"]=cfg;
        if !project.link["leaderSettings"].is_null(){config::check(&config::effective(&project.p,&project.link))?;}
        project.save(h,None,false)?;
        return Ok(Action::Return(config::summary(&project.p,&project.link,false)))
    }
    let p=&project.p;
    if p["archivedAt"].as_u64().unwrap_or(0)>0&&b["decision"]!="discard"{return Err(stale())}
    let version=text(&b["version"]);
    if b.get("version").is_some_and(|v|!v.is_string())||(!version.is_empty()&&b["decision"]!="discard"&&
        !rows(&p["versions"]).iter().any(|v|v["number"]==version)){return Err(bad())}
    let prior=rows(&project.link["leaderTurns"]).iter().find(|t|t["id"]==b["id"]).cloned();
    if prior.as_ref().is_some_and(|t|text(&t["version"])!=version){return Err(stale())}
    if b.get("decision").is_some(){
        if relay&&matches!(text(&b["decision"]),"approve"|"approve-selected")&&
            prior.as_ref().is_some_and(|v|v["versionProposal"].is_string()){return Err(deny())}
        if let Some(v)=b.get_mut("edit"){
            if clean(&v.to_string(),&h.auth.token)!=v.to_string(){return Err(bad())}
        }
        return decision::apply(h,project,prior.ok_or_else(bad)?,&b).map(Action::Return)
    }
    let prompt=clean(text(&b["prompt"]).trim(),&h.auth.token);
    if prompt.is_empty()||prompt.encode_utf16().count()>6000{return Err(bad())}
    if let Some(old)=prior{
        if old["prompt"]!=prompt{
            let (status,Json(mut error))=stale();
            error["delivery"]=json!("not-sent");
            return Err((status,Json(error)))
        }
        return Ok(Action::Return(display::result(&project,&old)))
    }
    let size=b["taskSize"].as_str().unwrap_or("auto");
    if !matches!(size,"auto"|"single"|"parallel"|"detailed"){return Err(bad())}
    let turn=json!({"id":b["id"],"version":version,"prompt":prompt,"at":crate::usage::millis(),
        "taskSize":size,"decisionVersion":approved::decision(p),"state":"planning"});
    let plan_first=relay||p["planFirst"]==true||b["planFirst"]==true;
    project.save(h,Some(&turn),false)?;
    Ok(Action::Generate(Pending{project,turn,plan_first}))
}
