use super::*;
use std::{sync::{LazyLock,Mutex},time::{Duration,Instant},collections::HashMap};
type Cache=HashMap<String,(Instant,bool)>;
static CACHE:LazyLock<Mutex<Cache>>=LazyLock::new(Default::default);

// List rendering may briefly reuse an identity. Launch and input never call this path.
fn current(v:&V)->bool{
    let k=v.to_string();
    if let Ok(m)=CACHE.lock(){
        if let Some((_,ok))=m.get(&k).filter(|(at,_)|at.elapsed()<Duration::from_millis(1500)){
            return *ok
        }
    }
    let valid=folder::current(v).is_some();
    if let Ok(mut m)=CACHE.lock(){
        if m.len()>=1024{m.clear()}
        m.insert(k,(Instant::now(),valid));
    }
    valid
}
pub(crate) fn annotate(rows:&mut[V],terms:bool){
    if rows.is_empty(){return}
    let Some(state)=crate::history::policy::load(store::FILE)else{return};
    let Some(map)=state["sessionFolders"].as_object().filter(|v|!v.is_empty())else{return};
    for row in rows{
        let native=scope::native(row);
        let key=if terms{format!("term:{}",text(&row["id"]))}
            else if let Some(n)=&native{n.clone()}else{continue};
        let recent=map.get(&key).filter(|r|!terms||r["termGeneration"]==*row.get("folderGeneration").unwrap_or(&row["startedAt"]));
        let alias=recent.and_then(|r|r["alias"].as_str());
        if alias.is_some()&&native.is_some()&&alias!=native.as_deref(){continue}
        let Some(r)=native.as_deref().or(alias).and_then(|k|map.get(k)).or(recent)
            .filter(|r|r["revision"].is_u64())else{continue};
        let refs=list(&r["refs"]);
        let valid=refs.len()<=16&&current(&r["primary"])&&refs.iter().all(current);
        row["folderContext"]=json!({"sessionKey":key,"managed":true,"revision":r["revision"],
            "referenceCount":refs.len(),"primaryCwd":r["primary"]["path"],
            "trustState":if valid{"trusted"}else{"unknown"},
            "hasPendingChanges":row["workspaceFolders"]["revision"]!=r["revision"]});
    }
}
