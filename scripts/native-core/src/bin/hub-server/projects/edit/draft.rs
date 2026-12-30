use super::*;
mod options;
pub(super) fn make(b:&V,old:&V,id:&str,terms:&[V],data:&V,head:versions::Base)->Result<V>{
    if old["archivedAt"].as_u64().unwrap_or(0)>0{return Err(FROZEN)}
    let mut src=b.clone();
    src["id"]=json!(id);
    src["versions"]=versions::merge(b,old)?;
    let mut clean=portable::clean(&json!([src]),0).map_err(|_|INVALID)?["projects"][0].take();
    let mut out=if old.is_null(){json!({"id":id})}else{old.clone()};
    for field in ["name","cwd","goal","agent"]{out[field]=clean[field].take()}
    if old.is_object()&&out["cwd"]!=old["cwd"]&&(!rows(&old["termIds"]).is_empty()||
        rows(&old["tasks"]).iter().any(|t|t["stage"]!="planned"||!text(&t["worktreePath"]).is_empty())||
        !rows(&old["versions"]).is_empty()){return Err(FROZEN)}
    if b.get("decisions").is_some(){
        if clean["decisions"].is_null(){out.as_object_mut().ok_or(INVALID)?.remove("decisions");}
        else{out["decisions"]=clean["decisions"].take()}
    }
    out["termIds"]=folder::terminals(b,old,terms,data)?;
    out["versions"]=versions::verified(&clean["versions"],old,head)?;
    options::clean(&mut out,b,old)?;
    out["tasks"]=cards::merge(&out,b,old,clean["tasks"].take())?;
    constraints::check(&out,old)?;
    Ok(out)
}
