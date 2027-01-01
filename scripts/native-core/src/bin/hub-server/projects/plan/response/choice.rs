use super::*;
pub(super) fn decorate(d:&build::Draft,task:&mut V,row:&V,seen:&mut HashSet<String>)->Result<()>{
    if !d.options.is_empty(){
        let value=text(&row["execution"]);
        let reason=text(&row["selectionReason"]).trim();
        let (m,e)=value.split_once('@').ok_or_else(bad)?;
        if !d.options.iter().any(|v|v==value)||reason.is_empty()||reason.chars().any(char::is_control)||
            reason.encode_utf16().count()>200{return Err(bad())}
        task["aiChoice"]=json!({"agent":d.p["agent"],"model":m,"effort":e,"reason":reason});
    }
    let id=text(&row["existingTaskId"]);
    if d.review&&!id.is_empty(){
        let prev=d.old.iter().find(|v|v["id"]==id).ok_or_else(stale)?;
        if !seen.insert(id.into())||!rows(&task["after"]).is_empty(){return Err(bad())}
        let mut old=view::pick(prev,"id title detail");
        for k in ["checks","writePaths"]{if let Some(v)=prev.get(k){old[k]=v.clone()}}
        task["planTarget"]=old;
    }
    Ok(())
}
pub(super) fn inherit(d:&build::Draft,t:&mut V){
    t["version"]=d.parent["version"].clone();
    if d.remote{return}
    if d.parent["apiExecution"].is_object(){t["apiExecution"]=d.parent["apiExecution"].clone()}
    else{
        for k in ["agent","account","model","effort","serviceTier"]{
            if let Some(v)=d.parent.get(k){t[k]=v.clone()}
        }
        if text(&t["agent"]).is_empty(){t["apiExecution"]=V::Null}
    }
}
