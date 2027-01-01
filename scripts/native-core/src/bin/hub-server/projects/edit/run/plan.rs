use super::*;
mod existing;
use recovery::team;
pub(super) fn prepare(b:V,terms:Vec<V>,port:u16,token:&str)->Output{
    let (file,mut data)=transaction::open().map_err(deny)?;
    let (i,j)=record::find(&data,&b).map_err(deny)?;
    let p=&data["projects"][i];
    let t=&p["tasks"][j];
    if let Some(v)=existing::lookup(p,t,&b,&terms,token)?{return Ok(v)}
    scope::check(p,t,&b,&terms)?;
    writer::check(&data,p,t,&terms)?;
    use crate::projects::plan::harness;
    let role=harness::role(harness::task_role(t)).ok_or_else(||deny(INVALID))?;
    if !harness::allowed(&role,rows(&t["writePaths"])){return Err(conflict("역할에 허용된 수정 범위를 확인하세요."))}
    let base=baseline::start(p,t)?;
    if t["apiExecution"].is_object(){
        let prompt=team::prompt(&data,p,t,&b,&terms,token)?;
        return api::reserve(file,data,i,j,prompt,&b)
    }
    let mut cfg=team::configure(p,t,&b,port,token)?;
    approved::verify(&data,p,t,text(&cfg["cwd"]))?;
    if !settings::tier::supported(&cfg){return Err(conflict("선택한 모델에서 Fast 모드를 지원하지 않습니다."))}
    let prompt=team::prompt(&data,p,t,&b,&terms,token)?;
    let reason=cfg.as_object_mut().unwrap().remove("reason");
    let selection=view::pick(&cfg,"model effort serviceTier");
    let read=role["readOnly"]==true||t["writePaths"].as_array().is_some_and(Vec::is_empty);
    let cwd=text(&cfg["cwd"]).to_owned();
    let mut spec=crate::launch::project(cfg,read,port)?;
    let run=crate::schedule_write::new_uuid().map_err(|_|deny(IO))?;
    let card=json!({"projectId":p["id"],"taskId":t["id"],"runId":run,"readOnly":read});
    spec["meta"]["projectTask"]=card;
    spec["projectPrompt"]=prompt;
    let mut reserve=json!({"termId":spec["id"],"runId":run,"agent":spec["meta"]["agent"],
        "account":spec["meta"]["accountId"],"at":now(),
        "source":if !text(&t["agent"]).is_empty(){"task"}else{"project"}});
    if b["_automatic"]==true{reserve["automatic"]=json!(true)}
    reserve["startBase"]=base;
    if !b["_recover"].is_object()&&t["lastSessionId"].is_string(){
        reserve["previousSessionId"]=t["lastSessionId"].clone();
    }
    team::stamp(&mut reserve,p,t,&spec);
    if let Some(v)=crate::snippets::project_vault(&spec,token).map_err(deny)?{reserve["vault"]=v}
    for k in ["model","effort","serviceTier"]{if let Some(v)=selection.get(k){reserve[k]=v.clone()}}
    if let Some(reason)=reason{
        reserve["reason"]=reason;
        reserve["autoModel"]=json!(true);
    }
    if rows(&p["termIds"]).len()>=100||rows(&data["projects"]).iter().any(|v|rows(&v["termIds"]).contains(&spec["id"])){
        return Err(conflict("프로젝트의 터미널 연결 목록을 확인하세요."))
    }
    let mut stage=None;
    if !read{
        let (r,dir)=crate::projects::plan::snapshot::runs::start(p,t,&cwd,&run)?;
        if r.is_object(){
            reserve["fileRunId"]=r["id"].clone();
            if dir.is_some(){
                let runs=&mut data["projects"][i]["fileRuns"];
                if runs.is_null(){*runs=json!([])}
                runs.as_array_mut().ok_or_else(||deny(IO))?.push(r);
            }
        }
        stage=dir;
    }
    data["projects"][i]["tasks"][j]["nativeLaunch"]=reserve;
    let _lock=sessions::WRITE.write().map_err(|_|deny(IO))?;
    file.save(&data).map_err(deny)?;
    if let Some(dir)=stage{let _=dir.keep();}
    store::invalidate();
    Ok(spec)
}
