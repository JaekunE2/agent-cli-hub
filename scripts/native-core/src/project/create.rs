use super::*;

pub fn run(h:&Path,input:&V)->io::Result<V>{
    let b=&input["options"];
    let name=val(&b["name"]);
    if name.trim().is_empty()||val(&b["direction"]).trim().is_empty(){
        return Err(err("프로젝트 이름과 연구 방향이 필요합니다"))
    }
    let cfg=registry::config(h)?;
    let root=match val(&b["root"]){
        ""=>PathBuf::from(val(&cfg["projects_root"])),
        p=>std::path::absolute(p)?
    };
    let slug=registry::slug(name);
    let dir=root.join(&slug);
    if dir.try_exists()?{return Err(err(&format!("이미 있는 프로젝트 폴더: {}",dir.display())))}
    let parents=lineage::parents(b,&cfg)?;
    let now=Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true);
    let goal=match val(&b["goal"]){
        g if PHASES[..9].contains(&g)=>g,_=>"P9_review"
    };
    let mut gates=json!({});
    for phase in PHASES{gates[phase]=json!({"passed":false,"evidence":null})}
    let mut state=json!({
        "version":1,"project":name,"slug":slug,"created_at":now,"updated_at":now,
        "status":"running","phase":"P1_ideation","iteration":0,
        "next_action":"BRIEF.md 분석 → 아이디어 후보 도출 (P1)",
        "director_session_id":null,"wake_at":null,"wait_reason":"","gates":gates,"workers":[],
        "config":{"goal":goal,"venue_hint":b["venue"].as_str().filter(|t|!t.is_empty()),
            "approval_gates":b["approvalGates"].as_array().cloned().unwrap_or_default(),"overleaf_remote":null},
        "result":null,"result_summary":null,"lineage":lineage::info(b,&parents)
    });
    if let Some(budget)=cfg.get("budget"){state["budget"]=budget.clone()}
    let vars=template::vars(h,&cfg,val(&input["node"]))?;
    fs::create_dir_all(&root)?;
    let stage=tempfile::Builder::new().prefix(".research-").tempdir_in(&root)?;
    scaffold::write(stage.path(),h,&vars,&state,b,&parents)?;
    fs::rename(stage.path(),&dir)?;
    let _=stage.keep();
    scaffold::git(&dir);
    for p in &parents{lineage::add_child(p,&slug)?}
    Ok(json!({"dir":dir,"slug":slug,"state":state}))
}
