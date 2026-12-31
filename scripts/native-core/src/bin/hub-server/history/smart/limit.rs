#[cfg(test)]
mod tests;
use super::{json,V};
use std::collections::HashSet;
fn value(r:&V,k:&str)->i64{r[k].as_i64().unwrap_or(0)}
fn at(r:&V)->i64{value(r,"endedAt")}
fn source(r:&V)->String{format!("{}:{}",r["agent"],r["source"])}
fn timing(r:&V)->Option<V>{
    if r["status"]!="done"||r["partialWaits"]==true||
        r["previousAttempts"].as_array().is_some_and(|v|!v.is_empty()){return None}
    let (start,end)=(r["startedAt"].as_i64()?,r["endedAt"].as_i64()?);
    let mut spans=r["waits"].as_array()?.iter().collect::<Vec<_>>();
    spans.sort_by_key(|w|value(w,"start"));
    let (mut last,mut ms)=(start,0i64);
    for span in spans{
        let to=value(span,"end").min(end);
        ms=ms.saturating_add(to.saturating_sub(last.max(value(span,"start"))).max(0));
        last=last.max(to);
    }
    let phase=r["history"][0]["message"].as_str().and_then(|s|s.strip_prefix('[')?.split_once(']'))
        .map(|(s,_)|s.to_ascii_lowercase()).filter(|s|matches!(s.as_str(),"analysis"|"design"|"build"|"test"|"summary"|"follow-up"|"task"));
    (end.saturating_sub(start)>ms).then(||json!({"agent":r["agent"],"channel":r["channel"],"startedAt":start,"endedAt":end,"waitMs":ms,"phase":phase}))
}
pub(super) fn trim(book:&mut V){
    let id=book["currentId"].clone();
    let mut times=book["timings"].as_array().cloned().unwrap_or_default();
    let Some(rows)=book["recent"].as_array_mut()else{return};
    if rows.len()<=3&&times.len()<=21{return}
    let failed=rows.iter().filter(|r|r["status"]=="failed"&&!r["source"].is_null()).map(source).collect::<HashSet<_>>();
    let (mut seen,mut index,mut newer,mut group)=(HashSet::new(),0,None,1);
    rows.retain(|r|{
        let same=r["channel"]=="terminal"&&r["source"].as_str().is_some_and(|s|!s.is_empty())&&!seen.insert(source(r));
        if !same||r["status"]!="failed"{
            let closed=r["status"]=="done"&&r["percent"]==100||r["status"]=="answered"||r["status"]=="unverified"&&r["reason"]=="report";
            if closed&&newer.is_some_and(|t|at(r)<t||at(r)==t&&r["steeredAt"]!=t){group+=1}
            newer=Some(value(r,"startedAt"));
        }
        index+=1;
        let active=!matches!(r["status"].as_str(),Some("done"|"answered"|"failed"|"stopped"|"unverified"|"no-report"));
        let keep=group<=3&&index<=15||active||r["requestId"].is_string()&&r["requestId"]==id;
        if !keep&&!failed.contains(&source(r)){times.extend(timing(r))}
        keep
    });
    times.sort_by_key(|r|std::cmp::Reverse(at(r)));
    let mut ids=HashSet::new();
    times.retain(|r|ids.insert((r["agent"].clone(),r["channel"].clone(),value(r,"startedAt"),at(r))));
    times.truncate(21);
    if !times.is_empty(){book["timings"]=json!(times)}
}
