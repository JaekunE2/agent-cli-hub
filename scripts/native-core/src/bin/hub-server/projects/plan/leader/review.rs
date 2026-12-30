use super::*;
pub(super) fn proposals(t:&mut V){
    for (key,field) in [("proposals","title"),("proposalIds","id"),("proposalAfter","after"),
        ("proposalPaths","writePaths"),("proposalChecks","checks")]{
        let tasks=rows(&t["blueprint"]["tasks"]);
        if tasks.iter().any(|r|r.get(field).is_some()){
            t[key]=V::Array(tasks.iter().map(|r|r[field].clone()).collect())
        }
    }
}
pub(super) fn revise(t:&mut V,e:&V)->Result<()>{
    let title=text(&e["title"]).trim();
    let detail=e["detail"].as_str().ok_or_else(bad)?.trim();
    if title.is_empty()||title.encode_utf16().count()>240||detail.encode_utf16().count()>6000{return Err(bad())}
    let tasks=t["blueprint"]["tasks"].as_array_mut().ok_or_else(bad)?;
    if tasks.iter().any(|r|r["id"]!=e["id"]&&text(&r["title"]).to_lowercase()==title.to_lowercase()){return Err(bad())}
    let r=tasks.iter_mut().find(|r|r["id"]==e["id"]).ok_or_else(bad)?;
    r["title"]=json!(title);
    r["detail"]=json!(detail);
    r.as_object_mut().ok_or_else(bad)?.remove("aiChoice");
    if r["checks"].is_array(){
        let checks=e["checks"].as_array().filter(|a|!a.is_empty()&&a.len()<=12).ok_or_else(bad)?;
        if checks.iter().any(|c|text(c).trim().is_empty()||text(c).encode_utf16().count()>240){return Err(bad())}
        r["checks"]=e["checks"].clone()
    }
    t["planRevision"]=json!(t["planRevision"].as_u64().unwrap_or_default().saturating_add(1));
    proposals(t);
    Ok(())
}
pub(super) fn select(t:&mut V,ids:&V)->Result<Vec<V>>{
    let tasks=rows(&t["blueprint"]["tasks"]);
    if tasks.is_empty()&&t["versionProposal"].is_null(){return Err(bad())}
    if ids.is_null(){return Ok(tasks.to_vec())}
    let ids=ids.as_array().filter(|a|!a.is_empty()).ok_or_else(bad)?;
    let selected=tasks.iter().filter(|r|ids.contains(&r["id"])).cloned().collect::<Vec<_>>();
    if selected.len()!=ids.len()||selected.iter().any(|r|rows(&r["after"]).iter().any(|v|!ids.contains(v))){
        return Err(fail(StatusCode::BAD_REQUEST,"선택한 작업의 선행 작업을 함께 선택하세요."))
    }
    t["omitted"]=V::Array(tasks.iter().filter(|r|!ids.contains(&r["id"])).map(|r|r["title"].clone()).collect());
    t["selectedIds"]=json!(ids);
    Ok(selected)
}
