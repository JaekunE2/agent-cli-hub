use super::*;
pub(super) mod entry;
mod cache;
pub(super) use cache::read;
static SEEN:Mutex<Vec<String>>=Mutex::new(Vec::new());
pub(super) static DEFAULTS:LazyLock<V>=LazyLock::new(||serde_json::from_str(include_str!("models.json")).unwrap());
pub(crate) fn observed(name:&str){
    if !name.starts_with("claude-")||!entry::model(name){return}
    if let Ok(mut ids)=SEEN.lock(){
        if !ids.iter().any(|s|s==name){
            if ids.len()>=32{ids.remove(0);}
            ids.push(name.to_owned())
        }
    }
}
fn build(prefs:&V)->V{
    let mut out=json!({"gflowEnabled":false});
    for key in ["codex","claude","agy","cursor"]{
        let cfg=match key{"codex"=>config::codex(),"agy"=>config::agy(),_=>config::Config::default()};
        let mut models=vec![];
        if !cfg.model.is_empty(){entry::push(&mut models,&cfg.model,"현재 기본")}
        let mut levels=cfg.enabled;
        let mut cached=false;
        if key=="codex"{
            let explicit=!levels.is_empty();
            let first=list(&DEFAULTS[key]).last().unwrap();
            entry::push(&mut models,s(&first[0]),s(&first[1]));
            for v in list(&cfg.cache["models"]){
                let id=s(&v["slug"]);
                if v["visibility"]!="list"||!entry::model(id){continue}
                cached=true;
                entry::push(&mut models,id,s(&v["display_name"]));
                if !explicit{
                    for t in list(&v["supported_reasoning_levels"]){levels.push(s(&t["effort"]).to_owned());}
                }
            }
        }
        if !cached{
            for v in list(&DEFAULTS[key]){entry::push(&mut models,s(&v[0]),s(&v[1]))}
        }
        if key=="claude"{
            if let Ok(ids)=SEEN.lock(){for id in ids.iter(){entry::push(&mut models,id,id)}}
        }
        let last=s(&prefs["byCli"][key]["model"]);
        if !last.is_empty(){entry::push(&mut models,last,last)}
        let effort=if entry::label(&cfg.effort).is_some(){cfg.effort.as_str()}else{""};
        let model=if entry::model(&cfg.model){cfg.model.as_str()}else{""};
        out[key]=json!({"models":models,"efforts":entry::efforts(key,&levels),
            "defaultEffort":effort,"defaultModel":model});
    }
    out
}
