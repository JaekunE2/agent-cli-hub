use super::*;
use crate::history::{catalog,files,policy};
mod recover;
pub(in crate::dashboard::home::codex::tokens) use recover::recover;
static SCAN:Mutex<scan::Queue>=Mutex::new(std::collections::VecDeque::new());
const PATH:&str="data/codex-native-positions.json";

pub(crate) fn active(active:&[V]){
    if !active.is_empty(){let _=batch(active,0);}
}
fn batch(active:&[V],first:i64)->Option<usize>{
    let mut queue=SCAN.try_lock().ok()?;
    let policy=policy::read()?;
    let file=File::open(PATH).ok()?;
    let mut cursors=file.read().ok()?.unwrap_or_else(||json!({}));
    let rows=cursors.as_object_mut()?;
    let mut changed=false;
    let mut budget=16*1024*1024;
    let mut count=0;
    for v in active.iter().take(128){
        if budget==0{break}
        count+=1;
        let sid=text(&v["id"]);
        if !files::valid(sid)||policy.hidden.contains(sid)||!v["at"].is_u64(){continue}
        let prior=rows.get(sid).unwrap_or(&V::Null);
        if prior["at"]==v["at"]{continue}
        let Some(src)=catalog::current(sid).filter(|s|s.agent=="codex")else{continue};
        let Some((saved,more))=scan::read(&src,prior,&mut budget,first,&mut queue)else{continue};
        if let Some(mut next)=saved{
            if files::plain(&src.path).is_some_and(|m|next["offset"]==m.len()){
                next["at"]=v["at"].clone();
            }
            if rows.len()>=4096&&!rows.contains_key(sid){
                if let Some(key)=rows.keys().next().cloned(){rows.remove(&key);}
            }
            rows.insert(sid.into(),next);
            changed=true;
        }
        if more{count-=1;break}
    }
    if changed&&(native::flush().is_err()||file.save(&cursors).is_err()){
        queue.clear();
        return None
    }
    Some(count)
}
