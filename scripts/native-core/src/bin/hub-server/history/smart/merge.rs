mod late;
pub(super) mod earlier;
use super::V;
pub(super) fn overlay(rows:&mut Vec<V>,current:&V,mut live:V)->Option<V>{
    let start=live["startedAt"].as_i64()?;
    let id=&live["requestId"];
    let Some(pos)=rows.iter().position(|r|r["requestId"]==*id)else{
        // A queued request can have a newer clock than the last observed CLI turn.
        if rows.iter().any(|r|r["startedAt"].as_i64().is_some_and(|n|n>start)){return None}
        return Some(live)
    };
    if pos!=0||current.is_string()&&current!=id{return None}
    let saved=&rows[pos];
    let recovered=late::confirmed(saved,&live,crate::usage::millis());
    if !recovered&&(!saved["endedAt"].is_null()||matches!(saved["status"].as_str(),Some("stopped"|"failed"|"done"|"answered"|"unverified"|"no-report"))){return None}
    let changed=live["changedAt"].as_i64()?;
    let mut history=saved["history"].as_array().cloned().unwrap_or_default();
    let last=history.last().and_then(|m|m["at"].as_i64()).unwrap_or_default();
    if last>changed||saved["startedAt"].as_i64().is_some_and(|n|n>changed){return None}
    if let Some(items)=live["history"].as_array(){
        for m in items.iter().filter(|m|m["at"].as_i64().is_some_and(|n|n>=last)){
            if !history.iter().any(|old|old["percent"]==m["percent"]&&old["message"]==m["message"]){
                history.push(m.clone());
            }
        }
    }
    if live["message"]==""||live["history"].as_array().and_then(|h|h.iter().rev().find(|m|
        m["percent"]==live["percent"]&&m["message"]==live["message"])).is_some_and(|m|m["at"].as_i64().is_some_and(|n|n<last)){
        live["message"]=saved["message"].clone();
        live["percent"]=saved["percent"].clone();
    }
    if history.len()>100{history.drain(..history.len()-100);}
    live["history"]=V::Array(history);
    let mut row=rows.remove(pos);
    if recovered{
        let m=row.as_object_mut()?;
        for k in ["reason","endedAt","confirming"]{m.remove(k);}
    }
    for (k,v) in live.as_object()?{
        if k!="startedAt"||row[k].is_null(){row[k]=v.clone()}
    }
    Some(row)
}
