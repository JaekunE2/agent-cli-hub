use super::*;
use crate::native_events;
mod agent;
mod board;
pub mod feeds;
pub use agent::verify;
fn invalid(msg:&'static str)->Problem{("INVALID_TRIGGER",msg)}
pub fn poll(data:&V,s:&V,initial:bool,terms:&[V],port:u16)->Result<V>{
    let t=&s["trigger"];
    let items=data["schedules"].as_array().ok_or(BUSY)?;
    let parent=items.iter().any(|r|r["state"]!="archived"&&r["id"]==t["target"]);
    let values=match t["event"].as_str(){
        Some("issues"|"mrs")=>match crate::projects::plan::forge_events(s,initial).map_err(invalid)?{
            Some(values)=>values,None=>return Ok(json!({"waiting":true}))
        },
        Some("gpu"|"chbook")=>feeds::values(s,port)?,
        Some("agent")=>agent::values(s,terms,initial)?,
        Some("file")=>{
            let dir=t["target"].as_str().ok_or(BUSY)?;
            if !crate::settings::check(std::path::Path::new(dir),true).unwrap_or(false){
                return Err(invalid("폴더 경로와 접근 권한을 확인하세요."))
            }
            native_events::files(dir.to_owned()).map_err(invalid)?
        }
        Some("succeeded"|"failed")=>vec![],
        _=>return Err(invalid("지원하지 않는 이벤트입니다."))
    };
    let runs:Vec<_>=data["runs"].as_array().ok_or(BUSY)?.iter()
        .filter(|r|r["scheduleId"]==s["id"]||r["scheduleId"]==t["target"])
        .map(|r|json!({"id":r["id"],"scheduleId":r["scheduleId"],"status":r["status"],
            "retryOf":r["retryOf"],"reason":r["reason"]})).collect();
    native_events::poll(&json!({"id":s["id"],"trigger":t,"overlap":s["overlap"],"initial":initial,
        "seen":s["eventSeen"],"pending":s["eventPending"],"runs":runs,"parent":parent,"values":values})).map_err(invalid)
}
pub fn update(s:&mut V,result:&V){
    if result["waiting"]==true{return}
    s["eventSeen"]=result["seen"].clone();
    s.as_object_mut().unwrap().remove("eventError");
    s.as_object_mut().unwrap().remove("eventBaselineRequired");
    if result["pending"].is_array(){s["eventPending"]=result["pending"].clone()}
    else{s.as_object_mut().unwrap().remove("eventPending");}
}
pub fn initialize(data:&mut V,item:&mut V,terms:&[V],port:u16)->Result<()>{
    native_events::validate(item,data["schedules"].as_array().ok_or(BUSY)?).map_err(invalid)?;
    item.as_object_mut().ok_or(BUSY)?.remove("eventSource");
    item.as_object_mut().ok_or(BUSY)?.remove("eventBoard");
    if feeds::forge(item){
        item["eventBoard"]=json!(crate::projects::plan::forge_scope(&item["trigger"]).map_err(invalid)?);
        item.as_object_mut().ok_or(BUSY)?.remove("eventSeen");
    }
    if item["trigger"]["event"]=="chbook"{item["eventBoard"]=json!(board::scope()?);}
    if item["trigger"]["event"]=="agent"{agent::bind(item,terms)?}
    if item["trigger"]["kind"]!="event"{return Ok(())}
    item["nativeTimer"]=json!(true);
    item.as_object_mut().ok_or(BUSY)?.remove("eventPending");
    let result=poll(data,item,true,terms,port)?;
    update(item,&result);
    let row=data["schedules"].as_array_mut().ok_or(BUSY)?.iter_mut().find(|s|s["id"]==item["id"]).ok_or(BUSY)?;
    *row=item.clone();
    Ok(())
}
