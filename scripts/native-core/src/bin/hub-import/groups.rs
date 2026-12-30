use crate::Error;
use serde_json::{Value as V,json};
use std::collections::HashSet;

fn sid(s:&str)->bool{
    s.strip_prefix("sid:").is_some_and(|s|(4..=120).contains(&s.len())
        &&s.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'_'|b'-')))
}
pub(super) fn favorites(v:&V)->Result<V,Error>{
    Ok(V::Array(v.as_array().ok_or(Error::Invalid)?.iter()
        .filter(|s|s.as_str().is_some_and(sid)).cloned().collect()))
}
pub(super) fn clean(v:&V)->Result<V,Error>{
    let mut ids=HashSet::new();
    let mut groups=vec![];
    for g in v["groups"].as_array().ok_or(Error::Invalid)?{
        let id=g["id"].as_str().ok_or(Error::Invalid)?;
        let name=g["name"].as_str().ok_or(Error::Invalid)?;
        if id.is_empty()||name.trim().is_empty()||!ids.insert(id){return Err(Error::Invalid)}
        let raw=&g["createdAt"];
        let time=raw.as_f64().or_else(||raw.as_str()?.trim().parse().ok()).unwrap_or(0.);
        let mut out=json!({"id":id,"name":name,"createdAt":time as i64,
            "hidden":g["hidden"].as_bool().unwrap_or(false)});
        if g["color"].as_str().is_some_and(|c|c.len()==7&&c.starts_with('#')
            &&c[1..].bytes().all(|b|b.is_ascii_hexdigit())){
            out["color"]=g["color"].clone();
        }
        groups.push(out);
    }
    let mut assignments=json!({});
    for (s,g) in v["assignments"].as_object().into_iter().flatten(){
        if sid(s)&&g.as_str().is_some_and(|id|ids.contains(id)){assignments[s]=g.clone()}
    }
    let mut order=json!({});
    for (id,list) in v["groupOrders"].as_object().into_iter().flatten(){
        if list.is_array()&&(id=="_ungrouped"||ids.contains(id.as_str())){order[id]=favorites(list)?}
    }
    Ok(json!({"version":1,"groups":groups,"assignments":assignments,"groupOrders":order}))
}
