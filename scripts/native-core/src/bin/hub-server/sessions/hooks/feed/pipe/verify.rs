use super::*;
use std::io::{Seek,SeekFrom,Read};
// The pipe contains only a journal key and digest. A hint alone is never an event.
pub(super) fn stored(s:&str)->Option<V>{
    let (key,hash)=s.split_once(' ')?;
    if hash.len()!=64||!key.strip_prefix("term-").or_else(||key.strip_prefix("sid-")).is_some_and(entry::key){return None}
    let dir=Path::new("data/hooks");
    if !crate::settings::check(dir,true).ok()?{return None}
    let path=dir.join(format!("{key}.jsonl"));
    let len=crate::history::files::plain(&path)?.len();
    let mut f=std::fs::File::open(path).ok()?;
    if !crate::archive::file::single(&f){return None}
    f.seek(SeekFrom::Start(len.saturating_sub(8192))).ok()?;
    let mut bytes=Vec::new();
    f.take(8192).read_to_end(&mut bytes).ok()?;
    let line=bytes.split(|b|*b==10).rev().find(|x|!x.is_empty()&&digest(x)==hash)?;
    let row:V=serde_json::from_slice(line).ok()?;
    let tid=text(&row["termId"]);
    let sid=text(&row["sessionId"]);
    if !entry::key(tid)||row["ts"].as_i64()?.abs_diff(now() as i64)>5000||
        key!=if sid.is_empty(){format!("term-{tid}")}else{format!("sid-{sid}")}{return None}
    Some(row)
}
pub(super) async fn publish(h:&Hub,v:&V,t:&V)->Option<()>{
    let sid=text(&t["sessionId"]).to_owned();
    if !text(&v["sessionId"]).is_empty()&&v["sessionId"]!=sid{return None}
    let mut safe=entry::parse(v,text(&t["id"]),&sid,&h.auth.token).ok()?;
    if spawn_blocking(move||policy::read().is_none_or(|p|p.hidden.contains(&sid))).await.ok()?{return None}
    safe["ts"]=v["ts"].clone();
    super::super::publish(safe,&t["startedAt"]);
    Some(())
}

