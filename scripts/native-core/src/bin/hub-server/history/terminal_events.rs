use super::{files,policy,V,json};
use std::{collections::{HashMap,HashSet},sync::{Arc,LazyLock,Mutex}};
mod journal;
mod index;
#[cfg(test)]mod tests;
pub(crate) use journal::collect;
pub(super) use index::read;
const NEW:&str="data/native-term-events.json";
const LEGACY:&str="data/term-events.json";
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn time(v:&V)->Option<i64>{
    chrono::DateTime::parse_from_rfc3339(v.as_str()?).ok().map(|d|d.timestamp_millis())
}

// Terminal events have no byte offset in the CLI log. Keep the source indices
// intact and attach them to the nearest visible conversation turn instead.
pub(super) fn attach(page:&mut V,events:&[V]){
    if events.is_empty(){return}
    let first=page["base"]==0;
    let total=page["total"].as_u64().unwrap_or(0);
    let last=page["base"].as_u64().unwrap_or(0)+page["messages"].as_array().map_or(0,Vec::len) as u64>=total;
    let Some(messages)=page["messages"].as_array_mut()else{return};
    let turns:Vec<_>=messages.iter().enumerate().filter_map(|(i,row)|{
        let at=time(&row["ts"])?;
        let raw=text(&row["text"]).trim();
        if raw.is_empty()||raw.starts_with('⚙')||raw.starts_with("[ChatGPT Dot("){return None}
        (row["role"]=="assistant"||row["role"]=="user").then_some((at,i))
    }).collect();
    let (Some((start,_)),Some((end,_)))=(turns.first(),turns.last())else{return};
    for e in events{
        let Some(at)=e["at"].as_i64()else{continue};
        if !first&&at<*start||!last&&at>*end{continue}
        let index=turns.partition_point(|(t,_)|*t<=at).saturating_sub(1);
        let row=&mut messages[turns[index].1];
        if row["terminalEvents"].is_null(){row["terminalEvents"]=json!([])}
        if let Some(items)=row["terminalEvents"].as_array_mut(){items.push(e.clone())}
    }
}
