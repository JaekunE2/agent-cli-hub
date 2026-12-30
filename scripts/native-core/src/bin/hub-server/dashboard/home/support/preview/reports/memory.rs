use super::*;
use std::{collections::VecDeque,time::{Instant,Duration}};
struct Item{key:String,id:String,recipe:V,at:Instant}
static CACHE:Mutex<VecDeque<Item>>=Mutex::new(VecDeque::new());
fn cleanup(q:&mut VecDeque<Item>){
    while q.front().is_some_and(|i|i.at.elapsed()>=Duration::from_secs(1800)){q.pop_front();}
}
pub(super) fn remember(key:&str,id:&str,entry:&str,r:&V)->bool{
    let Ok(mut q)=CACHE.lock()else{return false};
    cleanup(&mut q);
    if q.len()>=64{q.pop_front();}
    let mut recipe=r.clone();
    if let Some(o)=recipe.as_object_mut(){o.remove("videoId");}
    recipe["entry"]=entry.into();
    q.push_back(Item{key:key.into(),id:id.into(),at:Instant::now(),recipe});
    let key=key.to_owned();let id=id.to_owned();
    tokio::spawn(async move{
        tokio::time::sleep(Duration::from_secs(1800)).await;
        forget(&key,&id)
    });
    true
}
pub(super) fn forget(key:&str,id:&str){
    if let Ok(mut q)=CACHE.lock(){q.retain(|i|i.key!=key||i.id!=id)}
}
pub(in super::super) fn available(key:&str,id:&str)->bool{
    let Ok(mut q)=CACHE.lock()else{return false};
    cleanup(&mut q);
    q.iter().any(|i|i.key==key&&i.id==id)
}
pub(in super::super) fn replay(keys:&[String],id:&str)->Result<V>{
    let mut q=CACHE.lock().map_err(|_|IO)?;
    cleanup(&mut q);
    let row=q.iter().find(|i|i.id==id&&keys.contains(&i.key)).ok_or(CONFLICT)?;
    let key=row.key.clone();let reply=row.recipe.clone();
    drop(q);
    if !rows(&read(&key)?).iter().any(|v|v["id"]==id)||read(id)?["key"]!=key{return Err(CONFLICT)}
    Ok(reply)
}
