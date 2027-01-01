use super::{V,json,files,parse::Info};
use std::{sync::{Arc,Mutex,LazyLock},collections::{HashSet,HashMap},fs,path::Path,time::SystemTime};
type Data=Arc<V>;
type Entry=(SystemTime,u64,Data);
static CACHE:LazyLock<Mutex<HashMap<&'static str,Entry>>>=LazyLock::new(Default::default);
pub(crate) fn invalidate(file:&str){
    if let Ok(mut cache)=CACHE.lock(){cache.remove(file);}
}
pub(crate) fn load(file:&'static str)->Option<Data>{
    let path=Path::new(file);
    let mut cache=CACHE.lock().ok()?;
    if file.starts_with("data/"){crate::settings::check(Path::new("data"),true).ok()?;}
    let m=match path.symlink_metadata(){
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>{
            return Some(cache.entry(file).and_modify(|e|{
                if !e.2.is_null(){*e=(SystemTime::UNIX_EPOCH,0,Arc::new(V::Null))}
            }).or_insert_with(||(SystemTime::UNIX_EPOCH,0,Arc::new(V::Null))).2.clone())
        },
        _=>files::plain(path)?
    };
    if !m.is_file()||m.len()>32*1024*1024{return None}
    let stamp=m.modified().ok()?;
    if let Some((t,n,data))=cache.get(file){
        if *t==stamp&&*n==m.len(){return Some(data.clone())}
    }
    let s=fs::read_to_string(file).ok()?;
    if s.len() as u64!=m.len()||files::plain(path)?.modified().ok()?!=stamp{return None}
    let value:V=serde_json::from_str(s.trim_start_matches('\u{feff}')).ok()?;
    if !value.is_object()&&!value.is_array(){return None}
    let data=Arc::new(value);
    cache.insert(file,(stamp,m.len(),data.clone()));
    Some(data)
}
pub struct Policy{pub hidden:HashSet<String>,pub branches:Data,pub owners:HashMap<String,String>}
fn ids(rows:&V)->Option<HashSet<String>>{
    if rows.is_null(){return Some(HashSet::new())}
    rows.as_array()?.iter().map(|id|id.as_str().map(String::from)).collect()
}
pub fn read()->Option<Policy>{
    let projects=load("data/projects.json")?;
    let hidden=ids(&projects["hidden"])?;
    let branches=load(".branches.json")?;
    if !branches.is_null()&&!branches.is_object(){return None}
    let mut owners=HashMap::new();
    for (key,link) in projects["links"].as_object().into_iter().flatten(){
        for id in link["ids"].as_array().into_iter().flatten().filter_map(V::as_str){
            owners.entry(id.to_owned()).or_insert_with(||key.clone());
        }
    }
    Some(Policy{hidden,branches,owners})
}
pub fn archived()->Option<HashSet<String>>{ids(&*load("data/session-archive.json")?)}
pub(super) fn hidden()->Option<HashSet<String>>{ids(&load("data/projects.json")?["hidden"])}
pub fn grouped()->Option<HashSet<String>>{
    let groups=load("session-groups.json")?;
    Some(groups["assignments"].as_object().into_iter().flat_map(|o|o.keys())
        .filter_map(|k|k.strip_prefix("sid:").map(String::from)).collect())
}
pub(crate) fn custom(v:&V)->Option<&str>{
    v.as_str().or_else(||v["title"].as_str()).filter(|s|!s.is_empty())
}
impl Policy{
    pub fn title(&self,id:&str,info:&Info)->String{
        let value=&self.branches["titles"][id];
        let fallback=if info.title.is_empty()||value["clearedTitle"]==info.title{&info.first}else{&info.title};
        custom(value).unwrap_or(fallback).chars().take(160).collect()
    }
    pub fn lineage(&self,id:&str)->V{
        let mut parent=V::Null;
        let mut children=vec![];
        for b in self.branches["branches"].as_array().into_iter().flatten(){
            let Some(p)=b["parentSessionId"].as_str()else{continue};
            let Some(c)=b["childSessionId"].as_str()else{continue};
            if (p!=id&&c!=id)||self.hidden.contains(p)||self.hidden.contains(c){continue}
            let edge=json!({"parentSessionId":p,"childSessionId":c,"parentTitle":custom(&self.branches["titles"][p]),
                "childTitle":custom(&self.branches["titles"][c]).or_else(||b["branchTitle"].as_str())});
            if c==id{parent=edge}else{children.push(edge)}
        }
        json!({"parent":parent,"children":children})
    }
}
