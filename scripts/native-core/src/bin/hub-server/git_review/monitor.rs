use super::{command,files,Path};
use crate::events;
use std::{collections::BTreeMap,sync::{LazyLock,Mutex},time::{Instant,Duration}};
type Watch=(Instant,String);
static OPEN:LazyLock<Mutex<BTreeMap<String,Watch>>>=LazyLock::new(Default::default);
pub(super) const STATUS:&[&str]=&["status","--porcelain=v2","--branch","-z","--untracked-files=all","--ignore-submodules=dirty"];

pub(super) fn watch(root:&str,raw:&str){
    if !events::viewing(){return}
    let Ok(mut map)=OPEN.lock()else{return};
    if let Some(v)=map.get_mut(root){v.0=Instant::now();return}
    if map.len()>=8{
        if let Some(old)=map.iter().min_by_key(|(_,e)|e.0).map(|(k,_)|k.clone()){map.remove(&old);}
    }
    map.insert(root.to_owned(),(Instant::now(),crate::remote_rows::hash(raw.as_bytes())));
}
pub(crate) fn sample(bus:&events::Bus){
    let roots={
        let Ok(mut map)=OPEN.lock()else{return};
        map.retain(|_,s|s.0.elapsed()<Duration::from_secs(60));
        map.keys().cloned().collect::<Vec<_>>()
    };
    for root in roots{
        if !events::viewing(){return}
        if !files::directory(Path::new(&root)).unwrap_or(false){continue}
        let Ok(data)=command::git(&root,STATUS)else{continue};
        let next=crate::remote_rows::hash(data.as_bytes());
        let Ok(mut map)=OPEN.lock()else{return};
        let Some((_,last))=map.get_mut(&root)else{continue};
        if *last!=next{
            *last=next;
            events::publish(bus,"git",&serde_json::json!({"cwd":root}));
        }
    }
}
