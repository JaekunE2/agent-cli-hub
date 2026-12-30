use super::*;
use std::{env,path::PathBuf,time::SystemTime};
type Item=(PathBuf,Option<SystemTime>,Option<SystemTime>,u64);
#[derive(PartialEq)]
struct Key{sources:Vec<Item>,names:Vec<String>,last:Vec<String>,saved:Vec<String>}
static LAST:Mutex<Option<(Key,V)>>=Mutex::new(None);
fn stamp(p:PathBuf)->Item{
    let m=crate::history::files::plain(&p);
    (p,m.as_ref().and_then(|m|m.created().ok()),m.as_ref().and_then(|m|m.modified().ok()),m.map_or(0,|m|m.len()))
}
pub(in crate::projects::options) fn read(prefs:&V)->V{
    let Ok(mut cache)=LAST.lock()else{return build(prefs)};
    let home=env::var_os("USERPROFILE").or_else(||env::var_os("HOME")).map(PathBuf::from).unwrap_or_default();
    let cx=env::var_os("CODEX_HOME").map(PathBuf::from).unwrap_or_else(||home.join(".codex"));
    let paths=[
        cx.join("config.toml"),
        cx.join("models_cache.json"),
        home.join(".claude/settings.json"),
        home.join(".gemini/antigravity-cli/settings.json"),
        PathBuf::from("data/agy-quota.json"),
    ];
    let names=SEEN.lock().map(|v|v.clone()).unwrap_or_default();
    let mut saved:Vec<String>=prefs["byAccount"].as_object().into_iter().flatten()
        .filter_map(|(_,row)|{
            let m=s(&row["model"]);
            (!m.is_empty()).then(||format!("{}:{m}",s(&row["agent"])))
        }).collect();
    saved.sort();
    saved.dedup();
    let key=Key{sources:paths.into_iter().map(stamp).collect(),names,
        last:["codex","claude","agy","cursor"].map(|k|s(&prefs["byCli"][k]["model"]).to_owned()).to_vec(),
        saved};
    if let Some((prev,v))=&*cache{if key==*prev{return v.clone()}}
    let value=build(prefs);
    *cache=Some((key,value.clone()));
    value
}
