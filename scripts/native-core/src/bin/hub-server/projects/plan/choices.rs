use super::*;
use std::sync::LazyLock;

// Reuse only choices made by this planner for this project and task definition.
static ISSUED:LazyLock<Mutex<HashMap<String,(i64,V)>>>=LazyLock::new(Default::default);
fn key(p:&V,t:&V,id:&str)->String{
    let data=json!([p["cwd"],p["agent"],text(&p["account"]),id,t["title"],t["detail"],t["checks"],t["writePaths"]]);
    crate::schedule::storage::digest(data.to_string().as_bytes())
}
pub(super) fn issue(p:&V,result:&V){
    let Ok(mut cache)=ISSUED.lock()else{return};
    let now=crate::usage::millis();
    cache.retain(|_,(at,_)|now-*at<3600000);
    for t in rows(&result["tasks"]){
        if !t["aiChoice"].is_object(){continue}
        if cache.len()>=512{
            let first=cache.iter().min_by_key(|(_,entry)|entry.0).map(|(id,_)|id.clone());
            if let Some(id)=first{cache.remove(&id);}
        }
        let id=t["planTarget"]["id"].as_str().unwrap_or(text(&t["id"]));
        cache.insert(key(p,t,id),(now,t["aiChoice"].clone()));
    }
}
pub(in crate::projects) fn attach(p:&V,t:&mut V){
    if p["autoModel"]!=true||t["stage"]!="planned"||t["apiExecution"].is_object()||
        !text(&t["model"]).is_empty()||!text(&t["effort"]).is_empty()||
        !text(&t["agent"]).is_empty()&&t["agent"]!=p["agent"]||
        t["account"].is_string()&&text(&t["account"])!=text(&p["account"]){return}
    let Ok(cache)=ISSUED.lock()else{return};
    if let Some((at,choice))=cache.get(&key(p,t,text(&t["id"]))){
        if crate::usage::millis()-*at<3600000{t["aiChoice"]=choice.clone()}
    }
}
