use super::*;
mod alias;
pub(super) use alias::keys;
pub(super) fn visible(v:&V,terms:&[V])->Result<V>{
    if list(v).is_empty(){return Ok(json!([]))}
    let projects=policy::load("data/projects.json").ok_or(IO)?;
    let hidden=list(&projects["hidden"]).iter().map(text).collect::<HashSet<_>>();
    let ids=projects.as_array().map(Vec::as_slice).unwrap_or_else(||list(&projects["projects"]));
    let mut seen=HashSet::new();
    let mut out=vec![];
    for row in list(v).iter().take(50){
        let key=text(row);
        if !alias::valid(key,true){continue}
        if let Some(id)=key.strip_prefix("proj:"){
            if !ids.iter().any(|p|p["id"]==id){continue}
        }
        let mut canonical=key.into();
        if let Some(id)=key.strip_prefix("term:"){
            let Some(t)=terms.iter().find(|t|t["id"]==id)else{continue};
            if let Some(sid)=alias::sid(t){canonical=sid}
        }
        if canonical.strip_prefix("sid:").is_some_and(|id|hidden.contains(id)){continue}
        if seen.insert(canonical.clone()){out.push(canonical)}
    }
    Ok(json!(out))
}
pub(super) fn write(b:&V,terms:&[V])->Result<V>{
    let on=b["on"].as_bool().ok_or(INVALID)?;
    let keys=keys(b,terms,true)?;
    let file=disk::File::open(FAVS)?;
    let mut raw=file.read()?.unwrap_or_else(||json!([]));
    let rows=raw.as_array_mut().ok_or(IO)?;
    if !rows.iter().all(V::is_string){return Err(IO)}
    rows.retain(|k|!keys.iter().any(|s|k==s));
    if on{rows.insert(0,json!(keys[0]));}
    rows.truncate(50);
    let result=visible(&raw,terms)?;
    file.save(&raw)?;
    policy::invalidate(FAVS);
    Ok(json!({"ok":true,"favs":result}))
}
