use super::*;
mod observe;
mod health;
pub(in crate::remote::access) use observe::start;
const FILE:&str="dots-recovery.json";
fn signature()->Result<(String,V)>{
    let d=file("apps.json")?.read()?.ok_or(MISSING_APP)?;
    let (app,_)=resolve(&d)?;
    let expected=if unified(app){"node launch.mjs"}else{"node launch.js"};
    let mut a=rows(&app["actions"]).iter().filter(|v|v["id"]=="start");
    let first=a.next().ok_or(INVALID)?;
    if a.next().is_some()||first["kind"]!="command"||first["cmd"]!=expected{return Err(INVALID)}
    let key=cli::default_identity()?;
    Ok((crate::hex(&Sha256::digest(json!([app,key]).to_string())),app.clone()))
}
pub(in super::super) fn serve(b:&V,edit:bool)->Result<V>{
    let _g=WRITE.lock().map_err(|_|IO)?;
    let f=file(FILE)?;
    let mut cfg=f.read()?.unwrap_or_else(||json!({}));
    if !cfg.is_object(){return Err(IO)}
    if edit{
        cfg=if b["enabled"].as_bool().ok_or(INVALID)?{
            json!({"key":signature()?.0,"at":cfg["at"]})
        }else{json!({})};
        f.save(&cfg)?;
    }
    let key=text(&cfg["key"]);
    let changed=!key.is_empty()&&!signature().is_ok_and(|(k,_)|k==key);
    Ok(json!({"ok":true,"local":true,"enabled":!key.is_empty(),"changed":changed,"at":cfg["at"]}))
}
fn candidate()->Option<(String,V)>{
    let cfg=file(FILE).ok()?.read().ok()??;
    let expected=cfg["key"].as_str()?;
    if expected.is_empty()||now().saturating_sub(cfg["at"].as_u64().unwrap_or(0))<1800000{return None}
    let (key,app)=signature().ok()?;
    if key!=expected{return None}
    let runs=file("app-runs.json").ok()?.read().ok()??;
    let run=&runs[text(&app["id"])][0];
    if run["status"]!="ok"||run["actionId"]!="start"||text(&run["runId"]).is_empty(){return None}
    Some((text(&run["runId"]).into(),app))
}
