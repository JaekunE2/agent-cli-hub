use super::*;
use serde_json::Map;
type Fields=Map<String,V>;
type Checked<T>=std::result::Result<T,&'static str>;
const INVALID:&str=BAD;
fn rows(v:&V)->&[V]{list(v)}
#[path="../../../../hub-server/local_llm/tool_args/schema.rs"]
mod schema;

pub(super) fn valid(meta:&V)->bool{
    let spec=&meta["parameters"];
    spec["type"]=="object"&&spec["properties"].is_object()&&
        spec.to_string().len()<=8192&&text(&meta["description"]).len()<=1024&&
        permission::safe(&spec.to_string())&&permission::safe(text(&meta["description"]))
}

pub(super) fn check(spec:&V,args:&V)->Result<()>{
    let fields=args.as_object().ok_or(BAD)?;
    if args.to_string().len()>2048||fields.len()>24{return Err(BAD.into())}
    schema::required(fields,spec)?;
    for (k,v) in fields{
        let prop=spec["properties"].get(k).ok_or(BAD)?;
        if !schema::accept(v,prop)||prop["enum"].as_array().is_some_and(|list|!list.contains(v))||
            v.is_object()||v.as_array().is_some_and(|a|a.iter().any(|item|item.is_array()||item.is_object())){
            return Err(BAD.into())
        }
    }
    Ok(())
}
