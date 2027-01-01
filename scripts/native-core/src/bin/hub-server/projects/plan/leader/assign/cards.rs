use super::*;
mod replace;
pub(super) fn add(p:&mut V,t:&mut V,tasks:Vec<V>)->Result<()>{
    let mapped=tasks.iter().map(|r|(text(&r["id"]).to_owned(),replace::key(r).clone())).collect::<HashMap<_,_>>();
    let version=t["targetVersion"].as_str().unwrap_or(text(&t["version"])).to_owned();
    t["taskIds"]=V::Array(tasks.iter().map(|r|replace::key(r).clone()).collect());
    let mut names=rows(&p["tasks"]).iter().filter(|r|text(&r["version"])==version&&r["stage"]!="done"&&
        !rows(&t["taskIds"]).contains(&r["id"]))
        .map(|r|text(&r["title"]).trim().to_lowercase()).collect::<HashSet<_>>();
    let key=if p["execution"]["leaderCards"]==true{&t["blueprint"]["executor"]}else{&p["execution"]["card"]};
    let owner=config::validate(key)?;
    for mut r in tasks{
        if !r["writePaths"].is_array(){return Err(stale())}
        if !names.insert(text(&r["title"]).trim().to_lowercase()){
            return Err(fail(StatusCode::CONFLICT,"같은 제목의 작업이 이미 있습니다. 계획에서 제목을 수정하세요."))
        }
        if r["planTarget"].is_object(){replace::apply(p,t,&r)?;continue}
        if let Some(deps)=r["after"].as_array_mut(){
            for dep in deps{*dep=mapped.get(text(dep)).ok_or_else(stale)?.clone()}
        }
        if owner.is_object(){
            if matches!(text(&owner["agent"]),"local"|"claude-api"){r["apiExecution"]=owner.clone()}
            else{
                for k in ["agent","account","model","effort","serviceTier"]{
                    if let Some(v)=owner.get(k){r[k]=v.clone()}
                }
            }
        }
        r["leaderTurnId"]=t["id"].clone();
        r["version"]=json!(version);
        r["stage"]=json!("planned");
        r["autoExclude"]=json!(false);
        let phase=if rows(&r["after"]).is_empty(){"ready"}else{"dependency"};
        r["timeline"]=json!([{"phase":phase,"at":crate::usage::millis()}]);
        p["tasks"].as_array_mut().ok_or_else(bad)?.push(r)
    }
    Ok(())
}
