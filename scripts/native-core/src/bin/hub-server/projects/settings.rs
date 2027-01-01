use super::*;
mod target;
pub(super) mod tier;
pub(super) use target::{api,choice,cli_fields};
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
pub(super) fn clean_target(t:&V,cursor:bool)->Option<V>{
    match text(&t["agent"]){
        "local"|"claude-api"=>api(t),
        "codex"|"claude"|"agy"|"cursor" if cursor||t["agent"]!="cursor"=>{
            for key in ["account","effort","model"]{t[key].as_str()?;}
            let mut v=json!({"agent":t["agent"]});
            choice(&mut v,t,false)?;
            Some(v)
        }
        _=>None
    }
}
fn execution(src:&V)->Option<V>{
    let mut out=json!({});
    for (key,t) in src.as_object()?{
        match key.as_str(){
            "leaderCards"=>{if t.as_bool()?{out[key]=json!(true)}}
            "plan"|"card"|"merge"=>{
                if key=="plan"&&t["agent"]=="cursor"&&
                    (!text(&t["account"]).is_empty()||!text(&t["effort"]).is_empty()){return None}
                out[key]=clean_target(t,true)?;
            }
            _=>return None
        }
    }
    Some(out)
}
fn review(src:&V)->Option<V>{
    if !matches!(text(&src["source"]),"custom"|"task"|"role"){return None}
    let mut out=json!({"source":src["source"],"autoFallback":src["autoFallback"].as_bool()?});
    if src["source"]=="custom"{out["target"]=clean_target(&src["target"],false)?;}
    let list=src["fallbacks"].as_array().filter(|a|a.len()<=20)?;
    out["fallbacks"]=V::Array(list.iter().map(|v|clean_target(v,false)).collect::<Option<Vec<_>>>()?);
    Some(out)
}
pub(super) fn apply(row:&mut V,source:&V)->Option<()>{
    if let Some(v)=source.get("execution"){row["execution"]=execution(v)?}
    if let Some(v)=source.get("reviewSettings"){row["reviewSettings"]=review(v)?}
    Some(())
}
