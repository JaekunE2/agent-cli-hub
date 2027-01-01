use super::*;

// Routing hint only. Launch rereads the file and verifies every directory identity.
pub(crate) fn managed(agent:&str,sid:&str)->bool{
    crate::history::policy::load(store::FILE).is_some_and(|state|
        state["sessionFolders"][format!("session:{agent}:{sid}")].is_object())
}

// A multi-root AGY conversation needs a saved primary, never an arbitrary first URI.
pub(crate) fn agy_primary(sid:&str,dirs:&[String])->Option<String>{
    let state=crate::history::policy::load(store::FILE)?;
    let saved=&state["sessionFolders"][format!("session:agy:{sid}")]["primary"];
    let path=saved["path"].as_str()?;
    let dir=dirs.iter().find(|p|if cfg!(windows){p.eq_ignore_ascii_case(path)}else{*p==path})?;
    folder::current(saved)?;
    Some(dir.clone())
}

pub(crate) fn started(meta:&V,id:&str)->Result<V>{
    let plan=&meta["workspaceFolders"];
    let generation=&meta["spawnedAt"];
    let term=format!("term:{id}");
    let key=plan["nativeKey"].as_str().unwrap_or(&term);
    store::with(true,|state|{
        let rows=&mut state["sessionFolders"];
        if rows[key]["revision"]!=plan["previous"]||!rows[&term].is_null(){return Err(STALE)}
        if key!=term{
            rows[&term]=json!({"termGeneration":generation,"alias":key})
        }
        rows[key]=plan["row"].clone();
        if key==term{rows[key]["termGeneration"]=generation.clone()}
        Ok(V::Null)
    })
}
// Adopt only an exact term generation, after the CLI resolved its real session id.
pub(crate) fn bound(term:&str,agent:&str,sid:&str,generation:&V){
    let key=format!("term:{term}");
    let Some(state)=crate::history::policy::load(store::FILE)else{return};
    let old=&state["sessionFolders"][&key];
    if old["termGeneration"]!=*generation||!old["revision"].is_u64(){return}
    let native=format!("session:{agent}:{sid}");
    let _=store::with(true,|s|{
        let rows=&mut s["sessionFolders"];
        if !rows[&native].is_null()||rows[&key]!=*old{return Err(STALE)}
        let mut value=old.clone();
        value.as_object_mut().ok_or(IO)?.remove("termGeneration");
        rows[&native]=value;
        rows[&key]=json!({"alias":native,"termGeneration":generation});
        Ok(V::Null)
    });
}
