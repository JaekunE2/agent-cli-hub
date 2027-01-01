use super::*;
use crate::{history::{catalog,index},schedule::storage::digest};
use std::path::Path;
mod output;

// Re-read the indexed successful write only on verification. Never infer a
// producer from a link, a Git snapshot, a message offset, or a client field.
pub(crate) fn identify(b:&V,msg:&V,path:&Path,mtime:u64,hash:&str)->Option<String>{
    let key=text(&msg["workResult"]["id"]).parse::<u64>().ok()?;
    let sid=b["sid"].as_str()?;
    let src=catalog::lookup(sid)?;
    if src.agent!="codex"||msg["edited"]==true{return None}
    let store=index::get(&src)?;
    let mut idx=store.lock().ok()?;
    let (mut reader,..)=idx.refresh(&src)?;
    let offset=*idx.positions.get(usize::try_from(b["at"].as_u64()?).ok()?)?;
    let r=idx.info.work.as_ref()?.results.get(&offset)?;
    let (id,started)=r.origin.as_ref()?;
    let end=chrono::DateTime::parse_from_rfc3339(msg["ts"].as_str()?).ok()?.timestamp_millis();
    if r.id!=key||id==sid||!(*started..=end).contains(&i64::try_from(mtime).ok()?)||
        reader.message(offset)?["ts"]!=msg["ts"]{return None}
    let cwd=Path::new(&idx.info.cwd);
    let mut matching=r.files.iter().filter(|e|cwd.join(&e.path)==path);
    let file=matching.next()?;
    if matching.next().is_some()||file.partial{return None}
    let (id,file)=(id.clone(),file.clone());
    drop(idx);
    let span=file.refs.last()?;
    let bytes=reader.evidence(span.at,span.len)?;
    if digest(bytes)!=span.hash{return None}
    let event:V=serde_json::from_slice(bytes).ok()?;
    let turn=&event["payload"]["turn_id"];
    if !turn.is_null()&&turn!=&id{return None}
    let change=&patch::codex(&event)?["changes"][&file.path];
    if change["type"]=="delete"||change["move_path"].is_string(){return None}
    let same=if change["type"]=="add"{
        digest(change["content"].as_str()?.as_bytes())==hash
    }else{
        output::matches(change["unified_diff"].as_str()?,hash)
    };
    same.then_some(id)
}
