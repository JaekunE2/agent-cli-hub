use crate::prefs::{merge,THEMES,STYLES};
use axum::{Json,http::StatusCode};
use serde_json::{json,Value as V};
use std::{fs,io::{self,Write},path::Path,sync::Mutex};
pub(crate) static IO:Mutex<()>=Mutex::new(());
pub(super) fn check(path:&Path,folder:bool)->io::Result<bool>{
    let m=match fs::symlink_metadata(path){
        Err(e) if e.kind()==io::ErrorKind::NotFound=>return Ok(false),
        m=>m?
    };
    #[cfg(windows)]{
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes()&0x400!=0{return Err(io::ErrorKind::InvalidInput.into())}
    }
    if if folder{!m.is_dir()}else{!m.is_file()||m.len()>1024*1024}{
        return Err(io::ErrorKind::InvalidData.into())
    }
    Ok(true)
}
fn access(patch:Option<V>,bus:Option<crate::events::Bus>)->io::Result<V>{
    let _guard=IO.lock().map_err(|_|io::ErrorKind::Other)?;
    let dir=Path::new("data");
    let path=dir.join("ui-prefs.json");
    let mut old=if check(dir,true)?&&check(&path,false)?{
        let raw=fs::read_to_string(&path)?;
        serde_json::from_str::<V>(raw.trim_start_matches('\u{feff}'))?
    }else{json!({})};
    if !old.is_object(){return Err(io::ErrorKind::InvalidData.into())}
    if old["style"]=="ascii"{old["style"]=json!("default");old["theme"]=json!("matrix")}
    let Some(patch)=patch else{return Ok(json!({"ok":true,"prefs":old,"themes":THEMES,"styles":STYLES}))};
    let new=merge(&old,&patch,crate::usage::millis());
    if old!=new{
        let bytes=serde_json::to_vec_pretty(&new)?;
        if bytes.len()>1024*1024{return Err(io::ErrorKind::InvalidData.into())}
        fs::create_dir_all(dir)?;
        let mut tmp=tempfile::NamedTempFile::new_in(dir)?;
        tmp.write_all(&bytes)?;
        tmp.persist(path).map_err(|e|e.error)?;
        if let Some(bus)=bus{crate::events::publish(&bus,"ui-prefs",&json!({"prefs":new}))}
    }
    Ok(json!({"ok":true,"prefs":new}))
}
type Reply=(StatusCode,Json<V>);
async fn handle(input:Option<V>,bus:Option<crate::events::Bus>)->Reply{
    match tokio::task::spawn_blocking(move||access(input,bus)).await{
        Ok(Ok(v))=>(StatusCode::OK,Json(v)),
        _=>(StatusCode::SERVICE_UNAVAILABLE,Json(json!({"ok":false,"error":"UI preferences unavailable"})))
    }
}
pub async fn read()->Reply{handle(None,None).await}
pub async fn write(axum::extract::State(h):axum::extract::State<crate::Hub>,Json(v):Json<V>)->Reply{
    if !v.is_object(){return (StatusCode::BAD_REQUEST,Json(json!({"ok":false})))}
    handle(Some(v),Some(h.bus)).await
}

// A phone shares visual preferences, not the host's window arrangement.
pub(crate) async fn relay(h:crate::Hub,input:Option<V>)->Reply{
    let (status,Json(mut body))=match input{
        None=>read().await,
        Some(mut patch)=>{
            if let Some(fields)=patch.as_object_mut(){fields.remove("desktopLayout");}
            write(axum::extract::State(h),Json(patch)).await
        }
    };
    if let Some(prefs)=body.get_mut("prefs"){
        if let Some(fields)=prefs.as_object_mut(){fields.remove("desktopLayout");}
        let at=prefs["updatedAt"].as_i64().unwrap_or_default();
        *prefs=merge(&json!({}),prefs,at);
        if at>0{prefs["updatedAt"]=json!(at)}
    }
    (status,Json(body))
}
