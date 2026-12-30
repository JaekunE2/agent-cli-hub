use super::*;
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
