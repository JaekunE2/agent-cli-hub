use super::{V,json};
use std::collections::HashMap;
pub(super) fn group(rows:&mut Vec<V>,book:&V){
    let mut seen=HashMap::<(&str,&str),usize>::new();
    let mut grouped=Vec::<V>::with_capacity(rows.len());
    for (mut row,raw) in rows.drain(..).zip(book["recent"].as_array().into_iter().flatten().filter(|r|r["requestId"].is_string())){
        if let Some(source)=raw["source"].as_str().filter(|s|!s.is_empty()&&raw["channel"]=="terminal"){
            let key=(raw["agent"].as_str().unwrap_or_default(),source);
            if let Some(&n)=seen.get(&key).filter(|_|row["status"]=="failed"){
                let target=&mut grouped[n];
                if target["previousAttempts"].is_null(){target["previousAttempts"]=json!([])}
                row.as_object_mut().unwrap().retain(|k,_|matches!(k.as_str(),
                    "requestId"|"startedAt"|"endedAt"|"status"|"history"|"reason"|"usage"));
                target["previousAttempts"].as_array_mut().unwrap().insert(0,row);
                continue
            }
            seen.insert(key,grouped.len());
        }
        grouped.push(row)
    }
    *rows=grouped;
}
pub(super) fn select(rows:&[V],current:&V)->V{
    let Some(row)=rows.iter().find(|r|r["requestId"]==*current)else{return current.clone()};
    if row["agent"]=="codex"&&row["channel"]=="terminal"&&row["status"]=="failed"&&row["reason"]=="delivery"
        &&row["history"].as_array().is_some_and(Vec::is_empty){
        if let Some(at)=row["endedAt"].as_i64(){
            if let Some(active)=rows.iter().find(|r|r["agent"]=="codex"&&r["channel"]=="terminal"&&r["endedAt"].is_null()
                &&r["history"].as_array().and_then(|v|v.last()?["at"].as_i64()).is_some_and(|v|v>=at)){
                return active["requestId"].clone()
            }
        }
    }
    current.clone()
}

