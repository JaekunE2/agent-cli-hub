use super::*;
pub(super) const PATH:&str="gpu-servers.json";
pub(super) fn config()->Result<V>{
    let value=File::open("config.json")?.read()?.unwrap_or_else(||json!({}));
    if !value.is_object(){return Err(IO)}
    Ok(value)
}
pub(super) fn read(f:&File)->Result<V>{
    let mut v=f.read()?.unwrap_or_else(||json!({}));
    if !v.is_object(){return Err(IO)}
    for k in ["servers","removedIds"]{
        if v.get(k).is_none(){v[k]=json!([])}
        if !v[k].is_array(){return Err(IO)}
    }
    Ok(v)
}
fn merge(cfg:&V,data:&V)->Vec<V>{
    let mut list=vec![];
    let mut keys=HashMap::new();
    for (source,entries) in [("config",&cfg["servers"]),("ui",&data["servers"])]{
        for s in rows(entries){
            let id=text(&s["id"]);
            if !registry::id(id)||source=="config"&&rows(&data["removedIds"]).contains(&s["id"]){continue}
            let mut row=s.clone();
            row["source"]=source.into();
            match keys.get(id){
                Some(&i)=>list[i]=row,
                None=>{keys.insert(id.to_string(),list.len());list.push(row)}
            }
        }
    }
    list
}
pub(super) fn all(cfg:&V)->Result<Vec<V>>{
    Ok(merge(cfg,&read(&File::open(PATH)?)?))
}
pub(crate) fn registered_addresses()->HashMap<std::net::IpAddr,String>{
    let mut map=HashMap::new();
    let Ok(items)=config().and_then(|v|all(&v["gpu"]))else{return map};
    for host in items{
        let value=text(&host["ssh"]).rsplit('@').next().unwrap_or("").trim_matches(['[',']']);
        if let Ok(addr)=value.parse::<std::net::IpAddr>(){
            if !addr.is_unspecified()&&!addr.is_loopback(){map.insert(addr,text(&host["id"]).to_owned());}
        }
    }
    map
}
pub(super) fn find(id:&str)->Result<V>{
    if !registry::id(id){return Err(BAD)}
    all(&config()?["gpu"])?.into_iter().find(|s|s["id"]==id).ok_or(MISSING)
}
pub(crate) fn snapshot(state:&V,cfg:&V,relay:bool)->Result<Vec<V>>{
    all(cfg)?.iter().map(|s|Ok(view::present(s,state,relay))).collect()
}
pub(super) fn one(id:&str,cfg:&V,state:&V,extra:bool)->Result<V>{
    let s=all(cfg)?.into_iter().find(|s|s["id"]==id).ok_or(MISSING)?;
    let mut out=view::present(&s,state,false);
    if extra{
        for k in ["envs","pathMap"]{if s[k].is_object(){out[k]=s[k].clone()}}
        out["authMode"]=if credentials::exists(&s)&&text(&s["key"]).is_empty(){"password"}else{"key"}.into();
    }
    Ok(out)
}
mod view;
