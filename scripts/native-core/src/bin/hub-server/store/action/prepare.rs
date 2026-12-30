use super::*;
pub(super) fn choose(app:&V,b:&V)->Result<V,Fail>{
    let list=rows(&app["actions"]);
    let id=b.get("actionId").unwrap_or_else(||list.first().map(|a|&a["id"]).unwrap_or(&V::Null));
    let mut found=list.iter().filter(|a|a["id"]==*id);
    let action=found.next().filter(|_|!text(id).is_empty()).ok_or_else(||bad("실행할 작업을 찾을 수 없습니다."))?;
    if found.next().is_some(){return Err(bad("같은 작업 ID가 두 개 이상입니다."))}
    if action["useGpuQueue"]==true{return Err(bad("GPU 작업은 GPU 대기열에서 실행하세요."))}
    if action["kind"]=="agent"&&text(&action["prompt"]).trim().is_empty(){return Err(bad("프롬프트를 입력하세요."))}
    Ok(action.clone())
}

pub(super) fn reserve(hub:Hub,mut app:V,action:V,target:Option<V>,pin:Option<V>,body:V,schedule:Option<(&str,u64)>)->Result<Task,Fail>{
    let id=text(&app["id"]).to_owned();
    let run=match schedule{Some((id,_))=>id.to_owned(),None=>crate::auth::random().map_err(|_|unavailable())?};
    let _guard=writer()?;
    let lease=active::Lease::enter(&id,&run)?;
    let store=disk::snapshot("apps.json")?.1;
    let mut same=rows(&store["apps"]).iter().filter(|a|a["id"]==id);
    if !manifest::valid_id(&id)||same.next()!=Some(&app)||same.next().is_some(){
        return Err(fail(Code::CONFLICT,"앱 등록 정보가 변경됐습니다."))
    }
    let before=outputs::list(&app)?;
    let vars=params::values(&app,&action,&before,&body["params"])?;
    let settings=manifest::accept(&app,&V::Null)?;
    let command=match text(&action["kind"]){
        "command"|"pipeline"|""=>Some(command::build(&mut app,&action,&vars,settings)?),
        "agent"|"local"=>None,
        _=>return Err(bad("지원하지 않는 앱 작업입니다.")),
    };
    let seconds=action["timeoutSec"].as_f64().filter(|s|s.is_finite()&&*s>0.).unwrap_or(180.);
    let timeout=Duration::from_secs_f64(seconds.clamp(0.05,schedule.map_or(86400.,|s|s.1 as f64)));
    let mut row=json!({"runId":run,"appId":id,"actionId":action["id"],"actionLabel":action["label"],
        "kind":action["kind"],"status":"running","startedAt":now(),"finishedAt":null,
        "exitCode":null,"stdout":"","stderr":"","pinnedArtifacts":[]});
    if schedule.is_some(){row["scheduled"]=true.into()}
    journal::start(&row)?;
    Ok(Task{pin,app,action,vars,before,row,lease,hub,command,timeout,target})
}
