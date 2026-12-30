use super::*;

fn entry(item:&Value,registry:&Value,base:Option<&Path>)->Option<Value>{
    if !item.is_object()||!matches!(&item["draft"],Value::Null|Value::Bool(false)){return None}
    let rel=match item.get("path").or_else(||item.get("dir")){
        None=>PathBuf::new(),Some(v)=>path::relative(v.as_str()?)?
    };
    if let Some(base)=base{
        let raw=text(&item["repo"]);
        if raw.is_empty(){
            let child=path::relative(item["dir"].as_str()?)?;
            return local::row(item,registry,&base.join(child))
        }
        if let Some(dir)=path::absolute(raw){
            return local::row(item,registry,&dir.join(rel))
        }
    }
    metadata::github(item,registry)
}

pub(super) fn collect(source:&Value,data:&Value,base:Option<&Path>)->Option<Vec<Value>>{
    let adapter=source.get("adapter").map(Value::as_str).unwrap_or(Some("hub"))?;
    let (rows,registry)=match adapter{
        "hub"|""=>(&data["apps"],&data["registry"]),
        "items"=>(&data["items"],&Value::Null),
        "github"|"array"=>(data,&Value::Null),
        _=>return None
    };
    // An HTTP registry never gets a filesystem base, even if the caller also has one.
    let base=base.filter(|_|source.get("url").is_none());
    Some(rows.as_array()?.iter().take(500).filter_map(|raw|{
        let mapped;
        let item=if adapter=="github"{
            mapped=json!({"repo":raw["full_name"],"name":raw["name"],
                "description":raw["description"],"tags":raw["topics"]});
            &mapped
        }else if raw.is_string()&&matches!(adapter,"array"|"items"){
            mapped=json!({"repo":raw});
            &mapped
        }else{raw};
        entry(item,registry,base)
    }).collect())
}
