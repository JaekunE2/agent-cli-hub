use serde_json::{Value,json};
use std::sync::Arc;
mod source;
pub fn allowed(id:&str,meta:&Value)->Option<Arc<Value>>{
    let applied=&meta["workspaceFolders"];
    let mut state=source::read()?;
    if state.is_null(){
        if applied.is_null(){return Some(state)}
        state=Arc::new(json!({
            "sessionFolders":{},"schemaVersion":1,"trustRevision":0,"trustedFolders":[]
        }));
    }
    if state["schemaVersion"]!=1||!state["trustRevision"].is_u64()||
        !state["trustedFolders"].is_array(){return None}
    let rows=state["sessionFolders"].as_object()?;
    let native=match (meta["agent"].as_str(),meta["sessionId"].as_str()){
        (Some(agent),Some(sid))=>Some(format!("session:{agent}:{sid}")),
        _=>applied["nativeKey"].as_str().map(str::to_owned)
    };
    if let Some(term)=rows.get(&format!("term:{id}")).filter(|r|r["termGeneration"]==meta["spawnedAt"]){
        if let Some(key)=native{
            if let Some(alias)=term["alias"].as_str(){
                if alias!=key{return None}
            }else if rows.contains_key(&key){return None}
        }
    }
    if !applied.is_null(){
        let row=&applied["row"];
        if meta["cwd"]!=row["primary"]["path"]{return None}
        crate::folder::current(&row["primary"])?;
        let refs=row["refs"].as_array()?;
        if refs.len()>16{return None}
        for r in refs{crate::folder::current(r)?;}
    }
    Some(state)
}
