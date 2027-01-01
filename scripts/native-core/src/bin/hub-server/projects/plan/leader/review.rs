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
    if r["checks"].is_array(){
        let invalid=||fail(StatusCode::BAD_REQUEST,"세부 검증 항목은 카드당 1~12개, 각 항목은 한 줄 240자 이내로 작성하세요.");
        let checks=rows(&e["checks"]);
        if !(1..=12).contains(&checks.len()){return Err(invalid())}
        let mut clean=Vec::new();
        for item in checks{
            let s=text(item).trim_matches(|c:char|c=='\u{feff}'||(c!='\u{85}'&&c.is_whitespace()));
            if s.is_empty()||s.encode_utf16().count()>240||s.contains(['\r','\n']){return Err(invalid())}
            if clean.contains(&s){return Err(fail(StatusCode::BAD_REQUEST,"중복된 세부 검증 항목이 있습니다."))}
            clean.push(s)
        }
        r["checks"]=json!(clean)
    }
    r["title"]=json!(title);
    r["detail"]=json!(detail);
    r.as_object_mut().ok_or_else(bad)?.remove("aiChoice");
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
