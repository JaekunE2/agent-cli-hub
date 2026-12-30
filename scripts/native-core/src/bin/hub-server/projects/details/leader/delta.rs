use super::*;
use std::{collections::{HashMap,VecDeque},sync::Mutex};
type Digests=HashMap<String,String>;
struct Entry{project:String,relay:bool,stamp:String,hashes:Digests}
static SAVED:Mutex<VecDeque<Entry>>=Mutex::new(VecDeque::new());
pub(super) fn add(v:&mut V,project:&str,relay:bool,stamp:&str,since:Option<&String>){
    let Some(turns)=v["turns"].as_array_mut()else{return};
    let hashes=turns.iter().map(|t|(text(&t["id"]).to_owned(),tag(t))).collect::<Digests>();
    let Ok(mut recent)=SAVED.lock()else{return};
    let same=|e:&Entry|e.project==project&&e.relay==relay;
    let delta=if let Some(prev)=recent.iter().find(|e|same(e)&&Some(&e.stamp)==since){
        let order=turns.iter().map(|t|t["id"].clone()).collect::<Vec<_>>();
        turns.retain(|t|prev.hashes.get(text(&t["id"]))!=hashes.get(text(&t["id"])));
        Some(order)
    }else{None};
    recent.retain(|e|!same(e)||e.stamp!=stamp);
    if recent.len()>=24{recent.pop_front();}
    recent.push_back(Entry{project:project.to_owned(),relay,stamp:stamp.to_owned(),hashes});
    if let Some(order)=delta{
        v["delta"]=json!(true);
        v["order"]=V::Array(order)
    }
}
