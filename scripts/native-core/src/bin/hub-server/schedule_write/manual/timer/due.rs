use super::*;
use crate::schedule::slot;
pub fn reserve(h:&Hub,terms:&[V])->Result<Option<Plan>>{
    let (mut data,version)=db::snapshot(true).ok_or(BUSY)?;
    let Some((cursor,i))=earliest(&data)else{return Ok(None)};
    let at=now();
    if cursor>at||*h.stop.borrow(){return Ok(None)}
    let s=&mut data["schedules"][i];
    let trigger=&s["trigger"];
    let latest=slot(trigger,cursor,Some(at),false).map_err(|_|BUSY)?.ok_or(BUSY)?;
    let next=slot(trigger,at,None,true).map_err(|_|BUSY)?.ok_or(BUSY)?;
    let missed=slot(trigger,cursor,Some(at-60001),false).map_err(|_|BUSY)?;
    let skip_missed=missed.is_some()&&s["misfire"]!="run_once";
    let when=if skip_missed{missed.unwrap()}else{latest};
    let next=if skip_missed{slot(trigger,when,None,true).map_err(|_|BUSY)?.ok_or(BUSY)?}else{next};
    let held=held_skip(s,at);
    s["nextRunAt"]=json!(iso(next).map_err(|_|BUSY)?);
    s["lastConsumedAt"]=json!(iso(when).map_err(|_|BUSY)?);
    let item=s.clone();
    let reason=if held{Some("HELD")}
        else if skip_missed{Some("MISFIRE_SKIPPED")}
        else if prepare::busy(data["runs"].as_array().ok_or(BUSY)?){Some("OVERLAP")}
        else if item["nativeFolder"]==true||item["nativeAppKey"].is_string(){None}
        else{match bound::find(terms,&item["target"]){
            Err(_)=>Some("TARGET_MISSING"),
            Ok(t) if !schedule_term::idle(t)=>Some("TARGET_BUSY"),
            _=>None
        }};
    prepare::begin(h,&mut data,version,&item,terms,None,at,when,reason,None).map(Some)
}
