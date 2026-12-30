use super::*;
use std::{collections::BTreeSet,path::Path};
mod transcript;
fn collect(events:&[V],from:i64,t:&V,out:&mut BTreeSet<String>){
    for row in events{
        let target=text(&row["target"]);
        if row["ts"].as_i64().unwrap_or(0)<from||row["status"]!="done"||target.is_empty()||target.len()>2048{continue}
        if !text(&row["cwd"]).is_empty()&&row["cwd"]!=t["cwd"]{continue}
        if !text(&row["sessionId"]).is_empty()&&row["sessionId"]!=t["sessionId"]{continue}
        if !text(&row["termId"]).is_empty()&&row["termId"]!=t["id"]{continue}
        if matches!(text(&row["tool"]),"Write"|"Edit"|"MultiEdit"|"NotebookEdit"){
            out.insert(target.into());
        }
    }
}
pub(crate) fn recent(t:&V,rules:&policy::Policy)->BTreeSet<String>{
    let now=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as i64;
    let since=(now-900000).max(t["startedAt"].as_i64().unwrap_or(0)).max(t["lastInputAt"].as_i64().unwrap_or(0));
    paths(t,rules,since).0
}
pub(crate) fn paths(t:&V,rules:&policy::Policy,since:i64)->(BTreeSet<String>,bool){
    let (sid,tid)=(text(&t["sessionId"]),text(&t["id"]));
    let mut out=BTreeSet::new();
    if rules.hidden.contains(sid){return (out,false)}
    for (kind,key) in [("term",tid),("sid",sid)]{
        if key.is_empty()||key.len()>120||!key.bytes().all(|b|b.is_ascii_alphanumeric()||b"_-.".contains(&b)){continue}
        let path=format!("data/hooks/{kind}-{key}.jsonl");
        let from=if kind=="term"{since.max(t["startedAt"].as_i64().unwrap_or(0))}else{since};
        collect(&hooks::tail(Path::new(&path)),from,t,&mut out);
    }
    let partial=files::valid(sid)&&transcript::collect(sid,text(&t["cwd"]),since,&mut out)==Some(true);
    (out,partial)
}
