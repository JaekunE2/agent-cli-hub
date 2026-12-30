use super::*;
const BAD:&str="읽기 전용 도구의 이름과 인자를 확인하세요.";

mod schema;
pub(super) use schema::definitions as schema;

fn sanitize(v:&mut V,token:&str){
    match v{
        V::Object(map)=>for value in map.values_mut(){sanitize(value,token)},
        V::Array(a)=>for value in a{sanitize(value,token)},
        V::String(s)=>*s=redaction::clean(s,token),
        _=>()
    }
}
pub(super) fn execute(roots:&[PathBuf],func:&V,specs:&V,catalog:&V)->Result<V>{
    let name=text(&func["name"]);
    let args=&func["arguments"];
    let fields=args.as_object().ok_or(BAD)?;
    let spec=list(specs).iter().find(|s|s["function"]["name"]==name).ok_or(BAD)?;
    let params=&spec["function"]["parameters"];
    if !list(&params["required"]).iter().all(|s|fields.contains_key(text(s))){return Err(BAD.into())}
    for (k,v) in fields{
        let rule=&params["properties"][k];
        let ok=match text(&rule["type"]){
            "string"=>v.as_str().is_some_and(|s|s.len()<=4096),
            "integer"=>v.as_u64().is_some_and(|n|n>=rule["minimum"].as_u64().unwrap_or(0)&&
                n<=rule["maximum"].as_u64().unwrap_or(u64::MAX)),
            "boolean"=>v.is_boolean(),"array"=>v.is_array(),
            _=>false
        };
        if !ok{return Err(BAD.into())}
    }
    if (fields.contains_key("tail")||fields.contains_key("head"))&&
        (fields.contains_key("tail")&&fields.contains_key("head")||
        fields.contains_key("start_line")||fields.contains_key("max_lines")){
        return Err(BAD.into())
    }
    let index=args["workspace"].as_u64().unwrap_or(1).checked_sub(1).ok_or(BAD)?;
    let root=roots.get(usize::try_from(index).map_err(|_|BAD)?);
    let rel=text(&args["path"]);
    let mut value=if name=="read_tool"{
        if let Some(key)=args["name"].as_str(){
            list(catalog).iter().find(|t|t["name"]==key).ok_or(BAD)?.clone()
        }else{catalog.clone()}
    }else{
      let root=root.ok_or(BAD)?;
      match name{
        "write_file"|"edit_file"=>workspace::propose(root,name,args)?,
        "list_dir" if args["recursive"]==true=>workspace::search(root,name,args)?,
        "read_files"=>workspace::batch(root,args)?,
        "file_info"=>workspace::info(root,rel)?,
        "glob"|"search"|"find"=>workspace::search(root,name,args)?,
        "list_dir"=>workspace::entries(root,rel)?,
        "read_file"=>workspace::excerpt(root,rel,args)?,
        _=>return Err(BAD.into()),
      }
    };
    sanitize(&mut value,&env::var("CCD_TOKEN").unwrap_or_default());
    let data=value.to_string();
    if data.len()>128*1024{return Err(BAD.into())}
    if value["status"]=="proposal"{eprintln!("[변경 제안 · 미적용] {data}")}
    Ok(json!({"role":"tool","tool_name":name,"content":data}))
}
