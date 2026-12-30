use super::*;
use std::{path::Path,io::{Seek,SeekFrom,Read}};
pub(super) fn tail(path:&Path)->Vec<V>{
    fn load(path:&Path)->Option<Vec<u8>>{
        if !crate::settings::check(Path::new("data"),true).ok()?||!crate::settings::check(path.parent()?,true).ok()?{return None}
        let len=files::plain(path)?.len();
        let mut f=std::fs::File::open(path).ok()?;
        f.seek(SeekFrom::Start(len.saturating_sub(131072))).ok()?;
        let mut buf=Vec::new();
        f.take(131072).read_to_end(&mut buf).ok()?;
        Some(buf)
    }
    load(path).unwrap_or_default().split(|b|*b==10).filter_map(|b|serde_json::from_slice(b).ok()).collect()
}
mod fold;
pub(super) fn get(tid:&str,sid:&str,term:Option<&V>,history:&Activity,remote:bool)->V{
    let mut items=vec![];
    for (kind,k) in [("term",tid),("sid",sid)]{
        if k.is_empty()||!k.bytes().all(|b|b.is_ascii_alphanumeric()||b"_-.".contains(&b)){continue}
        let path=format!("data/hooks/{kind}-{k}.jsonl");
        for row in tail(Path::new(&path)){
            if !row["tool"].is_string()||row[if kind=="sid"{"sessionId"}else{"termId"}]!=k{continue}
            if kind=="term"{
                if !text(&row["sessionId"]).is_empty()&&row["sessionId"]!=sid{continue}
                if term.is_some_and(|t|row["ts"].as_i64().unwrap_or(0)<t["startedAt"].as_i64().unwrap_or(0)){continue}
            }
            items.push(row)
        }
    }
    let mut source="hook";
    if items.is_empty(){
        items.extend(history.tools.iter().cloned());
        source=if items.is_empty(){"none"}else{"transcript"};
    }else{
        items.sort_by_key(|v|v["ts"].as_i64().unwrap_or(0));
        items.dedup_by(|a,b|["ts","tool","target","subagentId","status"].iter().all(|k|a[*k]==b[*k]));
    }
    let raw=items.len().min(250);
    json!({"ok":true,"source":source,"rawCount":raw,"events":fold::rows(&items[items.len()-raw..],remote)})
}
