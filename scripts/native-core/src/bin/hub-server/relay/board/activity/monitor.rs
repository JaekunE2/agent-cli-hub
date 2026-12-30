use super::*;
use crate::Hub;
mod record;
mod queue;
pub(super) use queue::{start,select,projects as check_projects};

struct Event{
    kind:&'static str,target:String,occurrence:String,failed:bool,agent:String,code:V,at:u64,
}
fn name(v:&V)->String{
    v.as_u64().map_or_else(||text(v).into(),|n|n.to_string())
}
fn issue(kind:&'static str,target:String,occurrence:String,failed:bool,agent:&V,code:&V){
    if target.is_empty()||occurrence.is_empty()||target.len()>512||occurrence.len()>256{return}
    if target.starts_with('/')||target.ends_with('/')||target.contains(['\\',':']){return}
    let agent=text(agent).chars().take(24).collect();
    let code=if text(code).len()>40{V::Null}else if code.is_number()||code.is_string(){code.clone()}else{V::Null};
    queue::submit(Event{kind,target,occurrence,failed,agent,code,at:crate::usage::millis() as u64})
}
pub(crate) fn relay(occurrence:String,error:Option<&'static str>){
    issue("app","dots-relay/connection".into(),occurrence,error.is_some(),&V::Null,&json!(error))
}
pub(crate) fn app(r:&V){
    if !matches!(text(&r["status"]),"ok"|"error"){return}
    let code=if text(&r["reason"]).is_empty(){&r["exitCode"]}else{&r["reason"]};
    issue("app",format!("{}/{}",text(&r["appId"]),text(&r["actionId"])),name(&r["runId"]),
        r["status"]=="error",&V::Null,code)
}
pub(crate) fn schedule(data:&V,item:&V,ids:&[V]){
    if ids.is_empty(){return}
    let Some(item)=rows(&data["schedules"]).iter().find(|s|s["id"]==item["id"])else{return};
    if !text(&item["target"]["appId"]).is_empty(){return}
    for r in rows(&data["runs"]){
        if r["scheduleId"]!=item["id"]||!matches!(text(&r["status"]),"succeeded"|"failed"|"interrupted")||
            !ids.contains(&r["id"]){continue}
        issue("schedule",name(&item["id"]),name(&r["id"]),r["status"]!="succeeded",&item["target"]["cli"],&r["reason"])
    }
}
mod projects;
pub(super) use projects::inspect;
