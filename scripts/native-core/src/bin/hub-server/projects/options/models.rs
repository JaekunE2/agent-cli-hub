use super::*;
pub(super) mod entry;
mod cache;
pub(super) use cache::read;
pub(super) fn supports_fast(v:&V)->bool{
    list(&v["additional_speed_tiers"]).iter().any(|t|s(t)=="fast")
        ||list(&v["service_tiers"]).iter().any(|t|matches!(s(&t["id"]),"fast"|"priority"))
}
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
        let cfg=match key{"codex"=>config::codex(),"claude"=>config::claude(),"agy"=>config::agy(),_=>config::Config::default()};
        let mut models=vec![];
        if !cfg.model.is_empty(){entry::push(&mut models,&cfg.model,"현재 기본")}
        let mut levels=cfg.enabled.clone();
        let mut cached=false;
        if key=="codex"{
            let explicit=!cfg.enabled.is_empty();
            let mut entries:Vec<&V>=list(&cfg.cache["models"]).iter()
                .filter(|v|v["visibility"]=="list"&&entry::model(s(&v["slug"])))
                .collect();
            entries.sort_by_key(|v|v["priority"].as_i64().unwrap_or(i64::MAX));
            for v in entries{
                let id=s(&v["slug"]);
                cached=true;
                let mut m_efforts=vec![];
                for t in list(&v["supported_reasoning_levels"]){
                    let ef=s(&t["effort"]);
                    if entry::label(ef).is_none(){continue}
                    if (!explicit||cfg.enabled.iter().any(|e|e==ef))&&!m_efforts.iter().any(|x|x==ef){
                        m_efforts.push(ef.to_owned());
                    }
                    if !explicit&&!levels.iter().any(|x|x==ef){levels.push(ef.to_owned());}
                }
                let mut meta=json!({"supportsFast":supports_fast(v)});
                if !m_efforts.is_empty(){meta["efforts"]=json!(m_efforts)}
                let def_ef=s(&v["default_reasoning_level"]);
                if !def_ef.is_empty()&&entry::label(def_ef).is_some(){meta["defaultEffort"]=json!(def_ef)}
                if let Some(cw)=v["context_window"].as_u64(){meta["contextWindow"]=json!(cw)}
                if let Some(mcw)=v["max_context_window"].as_u64(){meta["maxContextWindow"]=json!(mcw)}
                entry::push_meta(&mut models,id,s(&v["display_name"]),Some(meta));
            }
        }
        if key=="agy"{
            for (id,label) in config::agy_quota_models(){entry::push(&mut models,&id,&label)}
        }
        if !cached{
            for v in list(&DEFAULTS[key]){entry::push(&mut models,s(&v[0]),s(&v[1]))}
        }
        if key=="claude"{
            if let Ok(ids)=SEEN.lock(){for id in ids.iter(){entry::push(&mut models,id,id)}}
        }
        if matches!(key,"claude"|"agy"|"codex"){
            if let Some(rows)=prefs["byAccount"].as_object(){
                for row in rows.values(){
                    if s(&row["agent"])==key{
                        let m=s(&row["model"]);
                        if !m.is_empty(){entry::push(&mut models,m,m)}
                    }
                }
            }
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
