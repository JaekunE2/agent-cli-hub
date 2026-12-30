use super::*;
use std::sync::OnceLock;
mod assets;
pub(crate) use assets::{asset,tags};

static CONFIG:OnceLock<V>=OnceLock::new();
pub(crate) fn init(cfg:&V){
    webapps::init(cfg);
    dooray::init(cfg);
    telegram::init(cfg);
    calls::init(cfg);
    drives::init(cfg);
    cleanup::init(cfg);
    delta_hub::init(cfg);
    let _=CONFIG.set(json!({"requests":cfg["requests"]!=false,"hub-cleanup":cfg["hubCleanup"]["rules"].is_array()}));
    if cfg["requests"]!=false{
        if let Ok(db)=requests::load(){requests::count(&db.1)}
    }
}
pub(crate) fn state(local:bool)->V{
    let mut state=json!({});
    if local{state["nativeWebApps"]=json!(true);state["webApps"]=json!(true)}
    if local&&telegram::enabled(){state["telegram"]=telegram::status()}
    if local&&calls::enabled(){state["callDigest"]=json!(true)}
    if local&&crate::remote::pickle_enabled(){state["pickleInbox"]=crate::remote::pickle_status()}
    if local&&drives::enabled(){drives::state(&mut state)}
    if local&&delta_hub::enabled(){state["delta"]=json!(true)}
    if local&&enabled("hub-cleanup"){state["hubCleanup"]=cleanup::status()}
    if local&&enabled("requests"){
        state["requestsInbox"]=requests::status();
    }
    state
}
pub(super) fn enabled(id:&str)->bool{
    if id=="web-apps"{return true}
    if id=="call-digest"{return calls::enabled()}
    if id=="pickle"{return crate::remote::pickle_enabled()}
    if id=="drives"{return drives::enabled()}
    CONFIG.get().is_some_and(|v|v[id]==true)
}

pub(super) fn list(local:bool)->Result<V>{
    let mut items=vec![];
    for (id,label,version,cli,on) in [
        ("pickle","Pickle",1,false,crate::remote::pickle_enabled()),
        ("web-apps","Web apps",0,false,true),
        ("dooray","Dooray",0,false,dooray::enabled()),
        ("telegram","Telegram",0,false,telegram::enabled()),
        ("call-digest","Call digest",0,false,calls::enabled()),
        ("drives","Drives",0,false,drives::enabled()),
        ("hub-cleanup","Hub cleanup",0,false,enabled("hub-cleanup")),
        ("requests","Requests",1,false,enabled("requests")),
        ("llm","Local LLM",0,true,true),
        ("remote-gpu","Remote GPU servers",0,true,true),
        ("delta-hub","Delta storage",0,true,true),
        ("gpt-rotation","GPT",0,true,true),
        ("mobile-web","Mobile web",0,false,crate::web::mobile::enabled()),
    ]{
        items.push(json!({"id":id,"name":label,"local":false,
            "apiVersion":if version>0{Some(version)}else{None},"enabled":on,
            "cliOnly":cli,"error":V::Null}));
    }
    if local{
        for ext in crate::store::plugin_catalog(&items){
            if let Some(m)=items.iter_mut().find(|r|r["id"]==ext["id"]){
                m["localOverrideError"]=ext["error"].clone();
            }else{items.push(ext)}
        }
    }
    Ok(json!({"plugins":items,"apiVersions":[1],"hooks":if dooray::enabled(){vec!["calendarSources"]}else{vec![]}}))
}
