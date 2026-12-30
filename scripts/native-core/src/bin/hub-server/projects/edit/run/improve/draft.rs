use super::*;
pub(super) fn job(p:&mut V,b:&V,id:&str)->Result<V>{
    let new=text(&b["taskId"]).is_empty();
    if new{
        register::append(p,id,text(&b["prompt"]),text(&b["version"]))?;
        portable::clean(&json!([p]),0).map_err(|_|INVALID)?;
    }
    let task=rows(&p["tasks"]).iter().find(|r|r["id"]==id).ok_or(STALE)?;
    let revision=p["revision"].as_u64().unwrap_or_default().checked_add(1).ok_or(IO)?;
    let mut job=json!({"projectId":p["id"],"taskId":id,"_improvement":b["requestId"],"_revision":revision,
        "retry":task["stage"]=="doing"});
    if !new{job["_extra"]=b["prompt"].clone()}
    Ok(job)
}
