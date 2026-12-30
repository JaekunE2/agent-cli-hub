use super::*;
fn encode(s:&str)->String{
    use std::fmt::Write;
    let mut out=String::new();
    for b in s.bytes(){
        if b.is_ascii_alphanumeric()||b"-_.!~*'()".contains(&b){out.push(b as char)}
        else{let _=write!(out,"%{b:02X}");}
    }
    out
}

pub(super) fn row(item:&Value,registry:&Value,dir:&Path)->Option<Value>{
    let dir=path::absolute(dir.to_str()?)?;
    let bytes=disk::read(&dir.join("app.json"),128*1024)?;
    let manifest=disk::parse(&bytes)?;
    if !manifest.is_object(){return None}
    let key=format!("local:{}",dir.to_str()?.to_lowercase());
    let mut row=metadata::row(item,registry);
    row["key"]=json!(key);
    row["local"]=json!(dir);
    row["repo"]=json!(dir);
    row["asset"]=json!("");
    row["version"]=json!(metadata::string(&manifest["version"],120));
    if manifest["requires"].is_object(){row["requires"]=manifest["requires"].clone()}
    let store=&manifest["store"];
    for (field,v,size) in [("name",&manifest,120),("description",&manifest,500),("tagline",store,140),("category",store,40)]{
        if row[field]==""{row[field]=json!(metadata::string(&v[field],size))}
    }
    if row["name"]==""{row["name"]=json!(dir.file_name()?.to_str()?)}
    let asset=|v:&Value|{
        let file=v.as_str()?;
        asset_file(file).then(||format!("/api/apps-store/asset?key={}&file={}",encode(&key),encode(file)))
    };
    if row["icon"]==""{
        if let Some(url)=asset(&store["icon"]){row["icon"]=json!(url)}
    }
    if row["screenshots"].as_array()?.is_empty(){
        let urls:Vec<_>=store["screenshots"].as_array().into_iter().flatten().filter_map(asset).take(6).collect();
        row["screenshots"]=json!(urls);
    }
    Some(row)
}
