mod recover;
mod link;
use super::{json,V};
use crate::{settings::check,schedule::storage::digest};
use std::{fs,io::Write,path::Path,sync::Mutex};
static IO:Mutex<()>=Mutex::new(());
fn bytes(path:&Path)->Option<Option<Vec<u8>>>{
    if !check(path,false).ok()?{return Some(None)}
    crate::library::files::read(path,1048576).ok()
}
pub fn read(id:&str,change:Option<bool>,hub:&crate::Hub)->Option<V>{
    update(id,change,hub,None,None)
}
pub(super) fn initialize(id:&str,hub:&crate::Hub,term:&str,started:u64)->Option<V>{
    update(id,Some(true),hub,Some((term,started)),None)
}
pub(super) fn record(h:&crate::Hub,id:&str,row:&V)->Option<()>{
    update(id,None,h,None,Some(row)).filter(|b|b["enabled"]==true).map(|_|())
}
fn update(id:&str,change:Option<bool>,hub:&crate::Hub,bind:Option<(&str,u64)>,row:Option<&V>)->Option<V>{
    let _locked=IO.lock().ok()?;
    let dir=Path::new("data/chat-progress");
    let file=dir.join(format!("{}.json",digest(id.as_bytes())));
    check(Path::new("data"),true).ok()?;
    check(dir,true).ok()?;
    let raw=bytes(&file)?;
    let change=change.filter(|_|bind.is_none()||raw.is_none());
    let mut book=match &raw{
        None=>json!({"key":id,"enabled":false,"recent":[]}),
        Some(data)=>serde_json::from_slice(data).ok()?,
    };
    if book["key"]!=id||!book["recent"].is_array()||!book["enabled"].is_boolean(){return None}
    let linked=bind.is_some_and(|(tid,stamp)|link::attach(dir,&mut book,tid,stamp));
    let recovered=recover::restore(&mut book,hub.boot_ms,||crate::structured::pending_answer(id));
    let edit=change.filter(|b|book["enabled"]!=*b);
    let dirty=if let Some(v)=row{book["enabled"]==true&&upsert(&mut book,v)?}else{false};
    if dirty||linked||recovered||edit.is_some(){
        if let Some(enabled)=edit{
            super::rule::forget(id);
            book["enabled"]=json!(enabled);
            if !enabled{
                let at=crate::usage::millis();
                for item in book["recent"].as_array_mut()?.iter_mut().filter(|r|r["endedAt"].is_null()
                    &&matches!(r["channel"].as_str(),Some("structured"|"direct"))){
                    item["status"]=json!("stopped");
                    item["endedAt"]=json!(at);
                    item["waitingSince"]=V::Null;
                    item["confirming"]=V::Null;
                }
            }
            book.as_object_mut()?.remove("rule");
        }
        super::limit::trim(&mut book);
        let rev=crate::usage::millis().max(book["updatedAt"].as_i64().unwrap_or(0).saturating_add(1));
        book["updatedAt"]=json!(rev);
        fs::create_dir_all(dir).ok()?;
        let mut tmp=tempfile::NamedTempFile::new_in(dir).ok()?;
        let encoded=serde_json::to_vec(&book).ok()?;
        if encoded.len()>1048576{return None}
        tmp.write_all(&encoded).ok()?;
        if bytes(&file)?!=raw{return None}
        if raw.is_some(){tmp.persist(&file).ok()?}else{tmp.persist_noclobber(&file).ok()?};
        crate::events::publish(&hub.bus,"chat-progress",&json!({"sessionId":id,"revision":rev}));
    }
    Some(book)
}
pub(crate) fn forget(id:&str)->bool{
    let Ok(_guard)=IO.lock()else{return false};
    let dir=Path::new("data/chat-progress");
    let file=dir.join(format!("{}.json",digest(id.as_bytes())));
    if check(Path::new("data"),true).is_err()||check(dir,true).is_err(){return false}
    super::rule::forget(id);
    let Some(content)=bytes(&file)else{return false};
    let Some(raw)=content else{return true};
    if !serde_json::from_slice::<V>(&raw).is_ok_and(|v|v["key"]==id){return false}
    fs::remove_file(file).is_ok()
}
fn upsert(book:&mut V,row:&V)->Option<bool>{
    let id=row["requestId"].as_str()?;
    let rows=book["recent"].as_array_mut()?;
    if let Some(old)=rows.iter_mut().find(|r|r["requestId"]==id){
        if old["changedAt"].as_i64()>=row["changedAt"].as_i64()||!old["endedAt"].is_null(){return Some(false)}
        *old=row.clone();
    }else{
        let pos=rows.iter().position(|r|r["startedAt"].as_i64()<=row["startedAt"].as_i64()).unwrap_or(rows.len());
        rows.insert(pos,row.clone());
        if pos==0{book["currentId"]=json!(id)}
    }
    Some(true)
}
