use super::{config,V,json};
use std::{fs,io::Write,path::Path};

static INIT:std::sync::Mutex<()>=std::sync::Mutex::new(());
const FILE:&str="chbook.json";
pub fn now()->String{chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true)}
pub fn id()->Option<String>{
    let v=crate::auth::random().ok()?;
    Some(format!("chb-{}-{}",&v[..4],&v[4..8]))
}
pub fn valid(v:&V)->bool{
    v.as_str().is_some_and(|s|(8..=36).contains(&s.len())&&s.to_ascii_lowercase().starts_with("chb-")
        &&s.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'))
}
fn save(old:&V,cfg:&V)->Option<()>{
    let parent=config::dir()?;
    fs::create_dir_all(&parent).ok()?;
    let mut f=tempfile::NamedTempFile::new_in(&parent).ok()?;
    f.write_all(cfg.to_string().as_bytes()).ok()?;
    f.as_file().sync_all().ok()?;
    if config::read(FILE)?!=*old{return None}
    let dst=parent.join(FILE);
    if old.is_null(){f.persist_noclobber(dst).ok()?}else{f.persist(dst).ok()?};
    Some(())
}
pub async fn store(old:V,next:V)->Option<V>{
    tokio::task::spawn_blocking(move||{
        let _guard=INIT.lock().ok()?;
        save(&old,&next)?;
        super::activity::select(&next);
        Some(next)
    }).await.ok()?
}
fn source()->Option<(V,V)>{
    let old=config::read(FILE)?;
    let data=Path::new("data");
    let legacy=data.join(FILE);
    let raw=if old.is_null()&&crate::settings::check(data,true).ok()?
        &&crate::settings::check(&legacy,false).ok()?{
        serde_json::from_slice(&fs::read(legacy).ok()?).ok()?
    }else{old.clone()};
    let cfg=if raw.is_null(){json!({})}else{raw};
    if !cfg.is_object(){return None}
    Some((old,cfg))
}
pub(super) fn select_existing(){
    if let Some((_,cfg))=source(){super::activity::select(&cfg)}
}
pub async fn load()->Option<V>{
    tokio::task::spawn_blocking(||{
        let _guard=INIT.lock().ok()?;
        let (old,mut cfg)=source()?;
        if !valid(&cfg["hubId"]){
            cfg["hubId"]=json!(id()?);
            cfg["issuedAt"]=json!(now());
        }
        for k in ["displayName","sessionLabel"]{
            if !cfg[k].is_string(){cfg[k]=json!("")}
        }
        if !cfg["pcName"].is_string(){cfg["pcName"]=json!(std::env::var("COMPUTERNAME").unwrap_or_else(|_|"hub-pc".into()))}
        if !cfg["envSummary"].is_string(){cfg["envSummary"]=json!(format!("{} · Rust",std::env::consts::OS))}
        if cfg!=old{save(&old,&cfg)?}
        super::activity::select(&cfg);
        Some(cfg)
    }).await.ok()?
}
