use crate::{Error,groups,plain,portable,schema};
use serde_json::{Value as V,json};
use std::path::Path;

pub fn schedules(mut v:V)->Result<V,Error>{
    if !schema::valid(&v){return Err(Error::Invalid)}
    for item in v["schedules"].as_array_mut().ok_or(Error::Invalid)?{
        if item["state"]=="active"{item["state"]=json!("paused")}
        item["nextRunAt"]=V::Null;
    }
    v["runs"]=json!([]);
    v["manualRequests"]=json!({});
    Ok(v)
}

fn ident(id:&str)->bool{
    !id.is_empty()&&id.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'-'|b'_'))
}

pub fn groups(root:&Path,v:&V)->Result<V,Error>{
    let mut out=groups::clean(v)?;
    let dir=root.join("data/group-wiki");
    let mut size=0;
    for (i,g) in v["groups"].as_array().ok_or(Error::Invalid)?.iter().enumerate(){
        let id=g["id"].as_str().ok_or(Error::Invalid)?;
        if id.len()>64||!ident(id){return Err(Error::Invalid)}
        let row=&mut out["groups"][i];
        let linked;
        let doc=if g["wikiRef"].is_null(){g}else{
            let key=g["wikiRef"].as_str().ok_or(Error::Invalid)?;
            if key.len()!=32||!key.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase())
                ||!plain(&dir)?.is_some_and(|m|m.is_dir()){return Err(Error::Invalid)}
            linked=portable::read(&dir.join(format!("{key}.json")))?.ok_or(Error::Invalid)?;
            if linked["id"]!=id{return Err(Error::Invalid)}
            &linked
        };
        size+=serde_json::to_vec(doc)?.len();
        if size>64*1024*1024{return Err(Error::Invalid)}
        wiki::attach(row,g,doc)?;
    }
    Ok(out)
}
mod wiki;
