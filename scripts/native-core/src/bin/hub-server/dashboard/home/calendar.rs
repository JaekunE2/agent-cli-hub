use super::*;
use crate::sessions::disk::File;
use axum::{Router,routing::{get,post}};
use sha1::{Digest,Sha1};
use std::{fs,io::Write,path::{Path,PathBuf},sync::Mutex,time::{SystemTime,UNIX_EPOCH}};
mod events;
mod google;
mod ms;
mod todo;

static LOCK:Mutex<()>=Mutex::new(());
pub(super) fn path(key:&str,default:&str)->Result<PathBuf>{
    let root=std::env::current_dir().map_err(|_|IO)?;
    let config=policy::load("config.json").ok_or(IO)?;
    if let Some(s)=config["calendar"][key].as_str().filter(|s|!s.is_empty()){
        let p=root.join(s);
        return crate::library::files::absolute(p.to_str().ok_or(IO)?).map_err(|_|IO)
    }
    Ok(root.join("data").join(default))
}
pub(super) fn secrets_dir()->Result<PathBuf>{
    let root=std::env::current_dir().map_err(|_|IO)?;
    let config=policy::load("config.json").unwrap_or_else(||json!({}).into());
    if let Some(s)=config["calendar"]["secretsDir"].as_str().filter(|s|!s.is_empty()){
        let p=root.join(s);
        return crate::library::files::absolute(p.to_str().ok_or(IO)?).map_err(|_|IO)
    }
    if let Some(s)=config["secretsDir"].as_str().filter(|s|!s.is_empty()){
        let p=root.join(s);
        return crate::library::files::absolute(p.to_str().ok_or(IO)?).map_err(|_|IO)
    }
    Ok(root.join("data").join("secrets"))
}
pub(super) fn sha1_12(s:&str)->String{
    crate::hex(&Sha1::digest(s.as_bytes()))[..12].to_owned()
}
pub(super) fn time_zone()->String{
    policy::load("config.json")
        .and_then(|c|c["calendar"]["timeZone"].as_str().filter(|s|!s.is_empty()).map(str::to_owned))
        .unwrap_or_else(||"UTC".to_owned())
}
pub(super) fn google_account()->String{
    policy::load("config.json")
        .and_then(|c|c["calendar"]["googleAccount"].as_str().map(str::to_owned))
        .unwrap_or_default()
}
pub(super) fn ms_config()->(Option<String>,String){
    let cfg=policy::load("config.json").unwrap_or_else(||json!({}).into());
    let url=cfg["calendar"]["msIcsUrl"].as_str().filter(|s|!s.is_empty()).map(str::to_owned);
    let label=cfg["calendar"]["msAccount"].as_str().filter(|s|!s.is_empty()).unwrap_or("Teams").to_owned();
    (url,label)
}
pub(super) fn read_json(path:&Path)->Option<V>{
    let raw=fs::read_to_string(path).ok()?;
    serde_json::from_str::<V>(raw.trim_start_matches('\u{feff}')).ok()
}
pub(super) fn write_json_atomic(path:&Path,val:&V)->Result<()>{
    let dir=path.parent().filter(|p|!p.as_os_str().is_empty()).unwrap_or_else(||Path::new("."));
    fs::create_dir_all(dir).map_err(|_|IO)?;
    let bytes=serde_json::to_vec_pretty(val).map_err(|_|IO)?;
    let mut tmp=tempfile::NamedTempFile::new_in(dir).map_err(|_|IO)?;
    tmp.write_all(&bytes).and_then(|_|tmp.as_file().sync_all()).map_err(|_|IO)?;
    #[cfg(unix)]{
        use std::os::unix::fs::PermissionsExt;
        let _=fs::set_permissions(tmp.path(),fs::Permissions::from_mode(0o600));
    }
    tmp.persist(path).map_err(|_|IO)?;
    Ok(())
}
pub(super) fn now_ms()->i64{
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d|d.as_millis() as i64).unwrap_or(0)
}
pub(super) fn now_iso()->String{
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true)
}
pub(super) fn add_days(d:&str,n:i64)->Option<String>{
    let base=chrono::NaiveDate::parse_from_str(d,"%Y-%m-%d").ok()?;
    let next=base.checked_add_signed(chrono::Duration::days(n))?;
    Some(next.format("%Y-%m-%d").to_string())
}
pub(super) fn date(s:&str)->bool{
    s.len()==10&&chrono::NaiveDate::parse_from_str(s,"%Y-%m-%d")
        .is_ok_and(|v|v.to_string()==s)
}
pub(super) fn local_items()->Result<Vec<V>>{
    let f=File::open(path("events","calendar.json")?).map_err(|_|IO)?;
    let ev=f.read().map_err(|_|IO)?.unwrap_or_else(||json!({"events":[]}));
    let mut items=todo::list()?;
    for e in ev["events"].as_array().ok_or(IO)?{
        if !e.is_object(){return Err(IO)}
        let mut event=json!({"kind":"event"});
        for k in ["id","title","date","time","end","endDate","note","updated"]{
            if let Some(v)=e.get(k).filter(|v|v.is_string()||v.is_null()){event[k]=v.clone()}
        }
        items.push(event);
    }
    Ok(items)
}
pub(super) fn run(op:&str,b:Option<V>,relay:bool,port:u16)->Result<V>{
    let writable=crate::instance::enabled(port,"CCD_CALENDAR_WRITE");
    let _guard=LOCK.lock().map_err(|_|IO)?;
    if let Some(body)=b{
        return match op{
            "/api/calendar/task"|"/api/calendar/task/add"=>todo::change(&body,op.ends_with("/add")),
            "/api/calendar/event"|"/api/calendar/event/delete"=>events::change(&body,op.ends_with("/delete")),
            _=>Err(BAD)
        }
    }
    let mut items=local_items()?;
    let sources=if relay{json!([])}else{crate::plugins::dooray::merge(&mut items)};
    items.extend(google::cached_events());
    items.extend(ms::cached_events());
    Ok(json!({"readOnly":!writable,"supportsEndDate":true,"items":items,"sources":sources,"todoError":null,
        "google":google::status(),
        "ms":ms::status()}))
}
pub(crate) fn extra_routes()->Router<Hub>{
    Router::new()
        .route("/api/calendar/google/auth",get(google::auth_handler))
        .route("/api/calendar/google/sync",post(google::sync_handler))
        .route("/api/calendar/google/disconnect",post(google::disconnect_handler))
        .route("/api/calendar/ms/connect",post(ms::connect_handler))
        .route("/api/calendar/ms/sync",post(ms::sync_handler))
        .route("/api/calendar/ms/disconnect",post(ms::disconnect_handler))
}
pub(crate) fn callback_route()->Router<Hub>{
    Router::new()
        .route("/api/calendar/google/callback",get(google::callback_handler))
}
