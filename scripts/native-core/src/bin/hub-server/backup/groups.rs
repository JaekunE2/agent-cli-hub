use super::*;
mod wiki;
pub(super) fn portable(raw:&V,from:Option<&Path>)->Result<V>{
    if raw.get("version").is_some_and(|v|*v!=1)||
        ["assignments","groupOrders"].iter().any(|k|raw.get(*k).is_some_and(|v|!v.is_object())){return Err(INVALID)}
    let mut index=sessions::portable_index(raw).map_err(|_|INVALID)?;
    let source=raw["groups"].as_array().ok_or(INVALID)?;
    let rows=index["groups"].as_array_mut().ok_or(INVALID)?;
    for (row,g) in rows.iter_mut().zip(source){
        let data=if let (Some(base),Some(key))=(from,g.get("wikiRef").filter(|v|!v.is_null())){
            let key=text(key);
            if key.len()!=32||!key.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase()){return Err(IO)}
            let path=base.join("data/group-wiki").join(format!("{key}.json"));
            let source=transaction::File::open(path)?.json()?.ok_or(IO)?;
            if source["id"]!=g["id"]{return Err(IO)}
            source
        }else{g.clone()};
        wiki::attach(row,&data)?;
    }
    Ok(index)
}
pub(super) fn merge(mut old:V,incoming:&V)->Result<V>{
    let local=sessions::portable_index(&old)?;
    let mut ids:std::collections::HashSet<String>=local["groups"].as_array().ok_or(IO)?.iter()
        .map(|g|text(&g["id"]).to_owned()).collect();
    for group in incoming["groups"].as_array().ok_or(INVALID)?{
        if ids.insert(text(&group["id"]).into()){old["groups"].as_array_mut().ok_or(IO)?.push(group.clone())}
    }
    for k in ["assignments","groupOrders"]{
        if old.get(k).is_none(){old[k]=json!({})}
        let map=old[k].as_object_mut().ok_or(IO)?;
        for (id,value) in incoming[k].as_object().ok_or(INVALID)?{
            map.entry(id).or_insert_with(||value.clone());
        }
    }
    Ok(old)
}
