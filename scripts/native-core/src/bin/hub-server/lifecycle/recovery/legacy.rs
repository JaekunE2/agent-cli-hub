use super::*;
use std::path::Path;
fn snapshot(suffix:&str)->Option<V>{
    let name=format!("terms-state{suffix}");
    let sqlite=format!("{name}.sqlite3");
    let path=Path::new(&sqlite);
    if path.try_exists().ok()?{
        let stat=crate::history::files::plain(path)?;
        if !stat.is_file()||stat.len()>64*1024*1024{return None}
        let raw=sql::read_checkpoint(path).ok()??;
        return serde_json::from_str(&raw).ok()
    }
    // A missing initialized database must never bring an older JSON snapshot back.
    if Path::new(&format!("{sqlite}.initialized")).try_exists().ok()?{return None}
    let file=sessions::disk::File::open(format!("{name}.json")).ok()?;
    Some(file.read().ok()?.unwrap_or_else(||json!({"termSeq":0,"terms":[]})))
}
pub(super) fn rows(suffix:&str)->Option<(u64,Vec<V>)>{
    let data=snapshot(suffix)?;
    let seq=data["termSeq"].as_u64().filter(|n|*n<=9_007_199_254_740_991)?;
    if data["terms"].as_array()?.iter().any(|t|t["id"].is_null()){return None}
    let mut rows=vec![];
    let mut ids=std::collections::HashSet::new();
    let mut sessions=std::collections::HashSet::new();
    for term in data["terms"].as_array()?.iter().rev(){
        let Some(item)=record::old(term)else{continue};
        if ids.insert(text(&item["id"]).to_owned())&&sessions.insert(text(&item["sessionId"]).to_owned()){
            rows.push(item)
        }
    }
    Some((seq,rows))
}
