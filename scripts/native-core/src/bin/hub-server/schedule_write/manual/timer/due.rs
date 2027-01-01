use super::*;
use crate::schedule::slot;
pub fn reserve(h:&Hub,terms:&[V])->Result<Option<Plan>>{
    let (mut data,version)=db::snapshot(true).ok_or(BUSY)?;
    let Some((cursor,i))=earliest(&data)else{return Ok(None)};
    let at=now();
    if cursor>at||*h.stop.borrow(){return Ok(None)}
    let s=&mut data["schedules"][i];
    if hold_end(s)==Some(cursor){
        let body=json!({"revision":s["revision"],"held":false});
        let _=commit(h,s["id"].as_str(),"hold",&body,terms)?;
        return Ok(None)
    }
    let trigger=&s["trigger"];
    let through=hold_end(s).map_or(at,|end|at.min(end-1));
    let latest=slot(trigger,cursor,Some(through),false).map_err(|_|BUSY)?.ok_or(BUSY)?;
    let missed=slot(trigger,cursor,Some(through-60001),false).map_err(|_|BUSY)?;
    let held=s["held"]==true;
    let skip_missed=!held&&missed.is_some()&&s["misfire"]!="run_once";
    let when=if skip_missed{missed.unwrap()}else{latest};
    let next=slot(trigger,when,None,true).map_err(|_|BUSY)?.ok_or(BUSY)?;
    let range=if let Some(last)=missed{
        Some(json!({"missedFromAt":s["nextRunAt"],"missedThroughAt":iso(last).map_err(|_|BUSY)?}))
    }else{None};
    s["nextRunAt"]=json!(iso(next).map_err(|_|BUSY)?);
    s["lastConsumedAt"]=json!(iso(when).map_err(|_|BUSY)?);
    let item=s.clone();
    let runs=data["runs"].as_array().ok_or(BUSY)?;
    let reason=if held{Some("HELD")}
        else if skip_missed{Some("MISFIRE_SKIPPED")}
        else if prepare::busy(runs)||runs.iter().any(|r|r["scheduleId"]==item["id"]&&r["trigger"]=="manual"&&
            ms(&r["finishedAt"]).is_some_and(|end|end>=when)){Some("OVERLAP")}
        else if item["nativeFolder"]==true||item["nativeAppKey"].is_string(){None}
        else{match bound::find(terms,&item["target"]){
            Err(_)=>Some("TARGET_MISSING"),
            Ok(t) if !schedule_term::idle(t)=>Some("TARGET_BUSY"),
            _=>None
        }};
    prepare::begin(h,&mut data,version,&item,terms,None,at,when,reason,range.as_ref()).map(Some)
}
