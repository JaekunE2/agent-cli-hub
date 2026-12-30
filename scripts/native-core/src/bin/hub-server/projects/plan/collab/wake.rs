use super::*;
use std::sync::LazyLock;
mod receipt;
mod target;
mod coordinate;
pub(super) mod recovery;
mod maintenance;
pub(super) use coordinate::update;
pub(in crate::projects) use maintenance::{refresh,pending};
mod deliver;
#[cfg(test)]
mod tests;
pub(super) use deliver::pick;
pub(super) use receipt::confirm;
pub(super) use deliver::start;
static SUBS:LazyLock<Mutex<HashMap<String,V>>>=LazyLock::new(Default::default);
fn key(row:&V)->String{json!([row["taskId"],row["sessionId"],row["agent"]]).to_string()}
fn identity(id:&V,row:&V)->String{json!([id,key(row),row["termId"],row["startedAt"]]).to_string()}
fn policy(c:&Room,row:&V)->Option<V>{
    let team=&c.b["team"];
    if team.is_object(){
        let entry=&team["sessions"][key(row)];
        if entry["muted"]==true{return None}
        if entry.is_object(){return Some(entry.clone())}
        return Some(json!({"since":team["since"],"done":[]}))
    }
    SUBS.lock().ok()?.get(&identity(&c.p["id"],row)).cloned()
}
pub(super) fn configure(c:&mut Room,b:&V)->Result<V>{
    if c.remote{return Err(forbidden())}
    let on=b["enabled"].as_bool().ok_or_else(invalid)?;
    let value=json!({"since":c.at,"done":[]});
    match text(&b["scope"]){
        "project"=>{
            if !on||!c.b["team"].is_object(){
                c.b["team"]=if on{json!({"since":c.at,"sessions":{}})}else{V::Null}
            }
            let mut map=SUBS.lock().map_err(|_|storage())?;
            map.retain(|_,v|v["projectId"]!=c.p["id"]);
        }
        "recovery"=>{
            if !c.b["team"].is_object(){return Err(invalid())}
            if !on||c.b["team"]["recoverySince"].as_u64().unwrap_or(0)==0{
                c.b["team"]["recoverySince"]=json!(if on{c.at}else{0})
            }
        }
        _=>{
            let row=target::lookup(c,b)?;
            if c.b["team"].is_object(){
                if on!=policy(c,&row).is_some(){
                    c.b["team"]["sessions"][key(&row)]=if on{value}else{json!({"muted":true})};
                }
            }else{
                let mut subs=SUBS.lock().map_err(|_|storage())?;
                let k=identity(&c.p["id"],&row);
                if on{subs.entry(k).or_insert_with(||json!({"projectId":c.p["id"],"since":c.at,"done":[]}));}
                else{subs.remove(&k);}
            }
        }
    }
    Ok(json!({"targets":target::rows_for(c)}))
}
pub(super) use target::{rows_for,meet};
