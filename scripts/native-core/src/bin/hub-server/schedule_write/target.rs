use super::*;
use std::{fs,path::Path};
pub fn uuid()->Result<String>{
    let mut b=[0u8;16];
    getrandom::fill(&mut b).map_err(|_|BUSY)?;
    b[6]=(b[6]&15)|64;
    b[8]=(b[8]&63)|128;
    let h:String=b.iter().map(|v|format!("{v:02x}")).collect();
    Ok(format!("{}-{}-{}-{}-{}",&h[..8],&h[8..12],&h[12..16],&h[16..20],&h[20..]))
}
const MISSING:Problem=("TARGET_MISSING","Check the project, task and working directory");
fn folder(v:&V)->bool{
    let Some(s)=v.as_str()else{return false};
    let path=Path::new(s);
    !s.starts_with(r"\\")&&!s.starts_with("//")&&path.is_absolute()&&path.is_dir()
}
fn project(t:&V)->Result<V>{
    let path=Path::new("data/projects.json");
    let meta=path.symlink_metadata().map_err(|_|MISSING)?;
    if !meta.is_file()||meta.len()>32*1024*1024{return Err(BUSY)}
    let v:V=serde_json::from_slice(&fs::read(path).map_err(|_|BUSY)?).map_err(|_|BUSY)?;
    let projects=v.as_array().or_else(||v["projects"].as_array()).ok_or(BUSY)?;
    let p=projects.iter().find(|p|p["id"]==t["projectId"]).ok_or(MISSING)?;
    if !folder(&p["cwd"]){return Err(MISSING)}
    Ok(p.clone())
}
pub fn context(t:&V,live:bool)->Result<V>{
    if !t["referenceDirs"].as_array().is_some_and(|dirs|dirs.iter().all(folder)){return Err(MISSING)}
    let p=if t["projectId"].is_null(){
        if !t["taskId"].is_null(){return Err(MISSING)}
        V::Null
    }else{project(t)?};
    if live&&!p.is_null(){
        let dir=|v:&V|Path::new(v.as_str().unwrap_or("")).canonicalize().ok();
        if dir(&p["cwd"]).is_none()||dir(&p["cwd"])!=dir(&t["cwd"]){return Err(MISSING)}
        if !p["pausedAt"].is_null()&&p["pausedAt"]!=false&&p["pausedAt"]!=0{
            return Err(("PROJECT_PAUSED","Project paused"))
        }
    }
    let context=crate::native_events::resolve(t,&p);
    if context["error"].is_string(){return Err(MISSING)}
    Ok(context)
}
pub fn check(v:&mut V,terms:&[V],prev:&V)->Result<()>{
    if v["target"]["appId"].is_string(){
        if !v["verification"].is_null(){return Err(("CAPABILITY_UNSUPPORTED","앱 작업에는 CLI 동작 검증을 지정할 수 없습니다."))}
        let proof=crate::store::action::scheduled::identity(&v["target"])
            .ok_or(("TARGET_MISSING","앱과 예약 가능한 동작을 확인하세요."))?;
        if v["nativeAppKey"].is_string()&&v["nativeAppKey"]!=proof["key"]{
            return Err(("TARGET_UNAVAILABLE","앱 동작이 변경되었습니다. 다시 저장하세요."))
        }
        v["nativeAppKey"]=proof["key"].clone();
        return Ok(())
    }
    if !v["target"]["sessionId"].is_null()||!v["target"]["termId"].is_null(){
        return super::bound::bind(v,terms,prev)
    }
    standalone(v)?;
    if v["target"]["projectId"].is_string(){
        let p=project(&v["target"])?;
        if v["target"]["cwd"].is_null(){v["target"]["cwd"]=p["cwd"].clone()}
        context(&v["target"],true)?;
    }
    if !folder(&v["target"]["cwd"]){return Err(MISSING)}
    super::manual::validate(v)
}
pub fn standalone(v:&V)->Result<()>{
    let t=&v["target"];
    if !t["sessionId"].is_null()||!t["termId"].is_null()||!t["appId"].is_null()||!v["verification"].is_null()
        ||!matches!(t["cli"].as_str(),Some("codex"|"claude"|"agy"))||!t["fallbackAccountId"].is_null()
        ||t["accountId"].as_str().is_none_or(str::is_empty){
        return Err(("CAPABILITY_UNSUPPORTED","예약 대상과 실행 계정을 확인하세요."))
    }
    Ok(())
}
pub(super) fn runner(t:&V)->Result<()>{
    let id=t["cli"].as_str().ok_or(MISSING)?;
    if !db::installed(id){
        return Err(("SCHEDULE_UNAVAILABLE","선택한 CLI 실행 파일을 찾지 못했습니다."))
    }
    let account=t["accountId"].as_str().ok_or(MISSING)?;
    if account!="default"&&!crate::store::accounts::choices(id).is_ok_and(|list|list.iter().any(|a|a["id"]==account)){
        return Err(("TARGET_UNAVAILABLE","선택한 예약 계정을 다시 확인하세요."))
    }
    Ok(())
}
pub fn check_folder(t:&V)->Result<()>{
    if folder(&t["cwd"]){Ok(())}else{Err(MISSING)}
}

