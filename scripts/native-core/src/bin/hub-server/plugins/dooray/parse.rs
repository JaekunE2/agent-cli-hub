use super::*;
use std::collections::HashSet;
use std::sync::LazyLock;
use regex::Regex;
mod event;
static TAG:LazyLock<Regex>=LazyLock::new(||Regex::new(r"^\s*\[([가-힣]{2,4})\]").unwrap());
static TRIM:LazyLock<Regex>=LazyLock::new(||Regex::new(r"\(.*?\)|\s+").unwrap());

fn key(v:&V)->String{if v.is_number(){v.to_string()}else{clean(v,100)}}
pub(super) fn events(c:&V,v:&V)->Result<V>{
    let mut allowed=HashMap::new();
    let mut names=vec![];
    for cal in rows(&v["calendars"]){
        let id=key(&cal["id"]);
        let name=clean(&cal["name"],100);
        if id.is_empty()||name.is_empty(){continue}
        let mine=match text(&c["calendars"][&name]){
            "mine"=>true,
            "all"=>false,
            "" if cal["type"]=="private"&&cal["default"]==true=>false,
            _=>continue
        };
        names.push(if mine{format!("{name}(내 것만)")}else{name.clone()});
        allowed.insert(id,(name,mine));
    }
    let raw=v["events"].as_array().or_else(||v["schedules"].as_array()).ok_or(BAD)?;
    let mut seen=HashSet::new();
    let mut events=vec![];
    if raw.len()>10000{return Err(BAD)}
    for e in raw{
        let Some((name,mine))=allowed.get(&key(&e["calendarId"]))else{continue};
        let Some(item)=event::one(c,e,name,*mine)else{continue};
        let id=(item["date"].to_string(),TRIM.replace_all(text(&item["title"]),"").into_owned());
        if seen.insert(id){events.push(item)}
    }
    Ok(json!({"events":events,"calendars":names}))
}
