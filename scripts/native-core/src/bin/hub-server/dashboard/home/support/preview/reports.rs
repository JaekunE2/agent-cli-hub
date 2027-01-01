use super::*;
use std::sync::Mutex;
use sessions::disk::File;
mod memory;
mod learning;
pub(super) mod video;
pub(super) use memory::{available,replay};
static EDIT:Mutex<()>=Mutex::new(());
fn open(key:&str)->Result<File>{
    if ![36,64].contains(&key.len())||!key.bytes().all(|x|x.is_ascii_hexdigit()||x==b'-'){return Err(BAD)}
    File::open(format!("data/preview-history/{key}.json")).map_err(|e|e.0)
}
pub(super) fn id()->Result<String>{crate::schedule_write::new_uuid().map_err(|_|IO)}
pub(super) fn save(p:&player::Player,id:&str,recipe:&V,results:&[V],previous:&V)->Result<V>{
    let (key,entry)=(p.key.as_str(),p.entry.as_str());
    let _lock=EDIT.lock().map_err(|_|IO)?;
    let file=open(key)?;
    let mut list=file.read().map_err(|e|e.0)?.unwrap_or_else(||json!([]));
    let rows=list.as_array_mut().ok_or(IO)?;
    let mut devices=vec![];
    for item in results{
        let mut device=json!({});
        for k in ["device","width","height","passed","error","incidents","network","overflow","elapsedMs","visualQa"]{
            device[k]=item[k].clone()
        }
        devices.push(device);
    }
    let passed=results.len()==2&&results.iter().all(|v|v["passed"]==true);
    let mut summary=json!({"id":id,"at":crate::usage::millis(),"entry":entry,"dynamic":false,"passed":passed,
        "assisted":recipe["assisted"]==true,"video":false,"devices":devices});
    if recipe["videoId"].is_string(){summary["videoId"]=recipe["videoId"].clone()}
    if previous.is_string(){summary["replayOf"]=previous.clone()}
    let report=open(id)?;
    if report.read().map_err(|e|e.0)?.is_some(){return Err(CONFLICT)}
    rows.insert(0,summary.clone());
    report.save(&json!({"key":key,"results":results})).map_err(|e|e.0)?;
    if let Err(e)=file.save(&list){
        if let Ok(item)=open(id){
            if item.read().ok().flatten().is_some_and(|v|v["key"]==key){let _=item.remove();}
        }
        return Err(e.0)
    }
    summary["replayable"]=json!(reusable(recipe)&&memory::remember(key,id,entry,recipe));
    drop(_lock);
    if let Some((sid,agent))=&p.session{
        if let Some(steps)=learning::steps(recipe,&summary){
            crate::project_memory::learn_preview(&p.dir,sid,agent,steps);
        }
    }
    Ok(summary)
}
fn reusable(recipe:&V)->bool{
    recipe["candidate"].is_null()&&recipe["assisted"]!=true&&recipe["styled"]!=true
}
include!("reports/remove.rs");
