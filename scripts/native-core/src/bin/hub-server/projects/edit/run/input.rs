use super::*;
pub(super) fn config(p:&V,t:&V,again:bool,port:u16,token:&str)->Output{
    let parent=rows(&p["tasks"]).iter().find(|r|r["id"]==t["parentId"]).unwrap_or(&V::Null);
    let agent=[t,p,parent].iter().map(|r|text(&r["agent"])).find(|s|!s.is_empty()).unwrap_or("codex");
    if t["apiExecution"].is_object()||!matches!(agent,"codex"|"claude"|"agy"){
        return Err(conflict("이 카드에는 지원되는 대화형 CLI가 필요합니다."))
    }
    let version=rows(&p["versions"]).iter().find(|v|v["number"]==t["version"]).unwrap_or(&V::Null);
    let cwd=if !text(&version["snapshotId"]).is_empty(){text(&version["workspace"])}
        else if !text(&t["worktreePath"]).is_empty(){text(&t["worktreePath"])}else{text(&p["cwd"])};
    if cwd.trim().is_empty(){return Err(conflict("버전 작업 폴더를 먼저 연결하세요."))}
    let mut cfg=json!({"kind":agent,"title":t["title"],"cwd":cwd});
    let manual=p["autoModel"]!=true;
    for key in ["model","effort","account"]{
        let from_parent=t["agent"]==agent&&(parent["agent"]==agent||
            text(&parent["agent"]).is_empty()&&p["agent"]==agent);
        let value=[Some(t),from_parent.then_some(parent),(p["agent"]==agent&&(manual||key=="account")).then_some(p)]
            .into_iter().flatten().filter_map(|r|r[key].as_str()).find(|s|key=="account"||!s.is_empty()).unwrap_or("");
        cfg[key]=json!(value);
    }
    let auto=p["autoModel"]==true&&p["agent"]==agent&&text(&p["account"])==cfg["account"]&&
        text(&t["model"]).is_empty()&&text(&t["effort"]).is_empty()&&!(t["agent"]==agent&&
            parent["agent"]==agent&&(!text(&parent["model"]).is_empty()||!text(&parent["effort"]).is_empty()));
    if cfg["account"]==format!("__cli__:{agent}"){cfg["account"]=json!("")}
    if text(&cfg["account"]).starts_with("agyswap:")&&!crate::projects::options::login::matches(agent,text(&cfg["account"])){
        return Err(conflict("허브 PC의 AGY 계정 목록을 새로고침하고 사용 중인 로그인을 확인하세요."))
    }
    let inherited=if t["agent"]==agent{parent}else{&V::Null};
    settings::tier::inherit(&mut cfg,&[t,inherited,if manual{p}else{&V::Null}]);
    if auto{
        let choice=selection::select(p,t,&cfg,again,port,token)?;
        for k in ["model","effort","reason"]{cfg[k]=choice[k].clone()}
    }
    Ok(cfg)
}
