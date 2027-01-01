use super::*;
pub(super) fn clean(out:&mut V,b:&V,old:&V)->Result<()>{
    if settings::choice(out,b,false).is_none()||settings::apply(out,b).is_none(){return Err(INVALID)}
    for slot in ["plan","card","merge"]{
        let target=&out["execution"][slot];
        if target!=&old["execution"][slot]&&!settings::tier::supported(target){return Err(INVALID)}
    }
    if !settings::tier::supported(out)&&(out["serviceTier"]!=old["serviceTier"]||out["model"]!=old["model"]){return Err(INVALID)}
    for key in ["planFirst","worktreeIsolation","autoModel","useWiki","earlyChecks","nativeChecks","autopilot","autoCloseDoneTerms"]{
        if let Some(v)=b.get(key){
            if !v.is_boolean(){return Err(INVALID)}
            out[key]=v.clone()
        }else if old.is_null()&&matches!(key,"autopilot"|"autoCloseDoneTerms"){out[key]=json!(false)}
    }
    if let Some(v)=b.get("maxConcurrent"){
        if !matches!(v.as_u64(),Some(1..=6)){return Err(INVALID)}
        out["maxConcurrent"]=v.clone();
    }
    if let Some(v)=b.get("mcpFallbackAgent"){
        match v.as_str(){
            Some("claude"|"codex"|"agy")=>out["mcpFallbackAgent"]=v.clone(),
            Some("")=>{out.as_object_mut().ok_or(INVALID)?.remove("mcpFallbackAgent");}
            _=>return Err(INVALID),
        }
    }
    if let Some(v)=b.get("linkedProjects"){
        let mut ids=vec![];
        for id in v.as_array().filter(|v|v.len()<=12).ok_or(INVALID)?{
            let s=text(id);
            if s.is_empty()||s.len()>80||id==&out["id"]||!s.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_'||b==b'-'){
                return Err(INVALID)
            }
            if !ids.contains(id){ids.push(id.clone())}
        }
        out["linkedProjects"]=V::Array(ids);
    }
    Ok(())
}
