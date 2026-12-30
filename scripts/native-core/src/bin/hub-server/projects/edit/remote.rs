use super::*;

// Reattach local settings under the same revision lock as the save.
pub(super) fn draft(b:&V,old:&V)->Result<V>{
    if b["revision"]!=old["revision"]{return Err(STALE)}
    if old.is_null()||!b["revision"].is_u64()||b["summaryOnly"]==true||
        ["cwd","account","execution","reviewSettings","worktreePath","apiExecution"]
            .iter().any(|k|b.get(k).is_some_and(|v|!v.is_null()&&v!="")){
        return Err(INVALID)
    }
    let mut out=old.clone();
    for k in ["name","goal","planFirst","useWiki","autoModel","maxConcurrent","linkedProjects"]{
        if let Some(v)=b.get(k){out[k]=v.clone()}
    }
    let tasks=b["tasks"].as_array().filter(|v|v.len()<=200).ok_or(INVALID)?;
    if rows(&old["tasks"]).iter().any(|old|!tasks.iter().any(|t|t["id"]==old["id"])){
        return Err(INVALID)
    }
    let mut edited=vec![];
    for t in tasks{
        if !t.is_object()||text(&t["id"]).is_empty()||edited.iter().any(|other:&V|other["id"]==t["id"])||["account","worktreePath","cwd","apiExecution"]
            .iter().any(|k|t.get(k).is_some_and(|v|!v.is_null()&&v!="")){return Err(INVALID)}
        let prior=rows(&old["tasks"]).iter().find(|v|v["id"]==t["id"]);
        let mut task=prior.cloned().unwrap_or_else(||json!({"id":t["id"]}));
        for k in ["title","detail","stage","kind","after","parentId","role","version","autoExclude","writePaths","checks"]{
            if let Some(value)=t.get(k){task[k]=value.clone()}
        }
        edited.push(task);
    }
    out["tasks"]=V::Array(edited);
    Ok(out)
}
