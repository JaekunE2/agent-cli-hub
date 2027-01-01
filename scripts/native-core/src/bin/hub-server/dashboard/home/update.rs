use super::*;
use std::sync::Mutex;
mod actions;
mod view;
pub(crate) use actions::router;
const FILE:&str="data/hub-update.json";
pub(super) static LOCK:Mutex<()>=Mutex::new(());
fn policy(v:&V)->Option<&str>{
    v.as_str().filter(|s|matches!(*s,"ask"|"auto"|"off"))
}
pub(super) fn state(path:&str,body:Option<V>,relay:bool,terms:&[V])->Result<V>{
    let _lock=LOCK.lock().map_err(|_|IO)?;
    let file=sessions::disk::File::open(FILE).map_err(|e|e.0)?;
    let mut v=file.read().map_err(|e|e.0)?.unwrap_or_else(||json!({}));
    if !v.is_object(){return Err(IO)}
    if path.ends_with("/dismiss-note"){
        if relay{return Err(StatusCode::FORBIDDEN)}
        if !v["postUpdateNote"].is_null(){
            v["postUpdateNote"]=V::Null;
            file.save(&v).map_err(|e|e.0)?
        }
        return Ok(json!({"ok":true}))
    }
    if let Some(b)=body{
        if relay{return Err(StatusCode::FORBIDDEN)}
        let old=v.clone();
        for (k,val) in b.as_object().ok_or(BAD)?{
            match k.as_str(){
                "policy"=>v[k]=policy(val).ok_or(BAD)?.into(),
                "skip" if val==false||val.is_null()=>v[k]=V::Null,
                "skip" if val==true||val.is_string()&&v["available"]["version"]==*val=>{
                    v[k]=text(&v["available"]["version"]).to_owned().into()
                }
                _=>return Err(BAD)
            }
        }
        if old!=v{file.save(&v).map_err(|e|e.0)?}
    }
    drop(_lock);
    Ok(view::get(&v,relay,terms))
}
