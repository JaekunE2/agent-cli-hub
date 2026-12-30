use serde_json::{Value as V,json};
use std::collections::HashSet;
type Result<T>=std::result::Result<T,&'static str>;
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
use std::collections::HashMap;
fn time(v:&V)->Result<i64>{
    chrono::DateTime::parse_from_rfc3339(text(v)).map(|t|t.timestamp_millis()).map_err(|_|"Invalid schedule timestamp")
}
pub fn prune(b:&V)->Result<V>{
    prune_at(b,b["now"].as_i64().ok_or("Invalid time")?)
}
pub fn prune_at(b:&V,now:i64)->Result<V>{
    let mut pinned=HashSet::new();
    let mut keys=vec![];
    for (k,v) in b["manualRequests"].as_object().ok_or("Missing requests")?{
        if time(&v["expiresAt"])?<=now{keys.push(k)}else{pinned.insert(text(&v["runId"]));}
    }
    let mut terminal=vec![];
    let mut used=HashSet::new();
    for (i,r) in rows(&b["runs"]).iter().enumerate(){
        let sid=text(&r["scheduleId"]);
        if matches!(text(&r["status"]),"queued"|"starting"|"running")||r["reason"]=="WORKER_UNCERTAIN"{
            used.insert(sid);
        }else{terminal.push((time(&r["finishedAt"])?,i,sid,text(&r["id"])))}
    }
    terminal.sort_by_key(|a|std::cmp::Reverse(a.0));
    let mut counts=HashMap::new();
    let mut expired=vec![];
    for (at,i,sid,id) in terminal{
        let n=counts.entry(sid).or_insert(0usize);
        *n+=1;
        if !pinned.contains(id)&&(*n>200||at<=now.saturating_sub(30*86400000)){
            expired.push(i)
        }else{used.insert(sid);}
    }
    let archived:Vec<_>=rows(&b["schedules"]).iter().enumerate().filter_map(|(i,s)|
        (s["state"]=="archived"&&!used.contains(text(&s["id"]))).then_some(i)).collect();
    Ok(json!([keys,expired,archived]))
}
