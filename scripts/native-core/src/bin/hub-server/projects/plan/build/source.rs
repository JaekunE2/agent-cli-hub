use super::*;
pub(super) fn read(p:&V,b:&V,t:&V,remote:bool)->Result<(String,String,bool,Vec<V>)>{
    let base=text(&p["cwd"]);
    if !remote&&t.is_null()&&b["cwd"]!=base{return Err(stale())}
    if base.is_empty()||base.encode_utf16().count()>1000{return Err(bad())}
    let source=!text(&b["sourceVersion"]).is_empty();
    if source&&(b["newVersionPlan"]!=true||t.is_object()){return Err(bad())}
    let num=if source{text(&b["sourceVersion"])}else if t.is_object(){text(&t["version"])}else{text(&b["projectVersion"])};
    let version=if num.is_empty(){&V::Null}else{
        rows(&p["versions"]).iter().find(|v|v["number"]==num).ok_or_else(stale)?
    };
    let (cwd,commit)=version::locate(p,version,source)?;
    let root=files::absolute(&cwd).map_err(|_|bad())?;
    if !files::directory(&root).map_err(|_|bad())?&&p["id"].is_string(){return Err(stale())}
    let review=p["id"].is_string()&&b["reviewChanges"]==true&&t.is_null();
    let tasks=rows(&p["tasks"]);
    let old=crate::projects::attention::for_plan(tasks,num).into_iter().map(|v|{
        let waiting=crate::projects::attention::waiting(v);
        let can_edit=!waiting&&review&&b["newVersionPlan"]!=true&&v["stage"]=="planned"&&
            text(&v["termId"]).is_empty()&&!v["lastRun"].is_object()&&!v["launchBlock"].is_object()&&
            !v["nativeLaunch"].is_object()&&v["reviewPaused"]!=true;
        let mut card=view::pick(v,if can_edit{"id title stage detail"}else{"title stage"});
        if waiting{
            card["blocked"]=json!(true);
            card["reviewStatus"]=v["reviewStatus"].clone();
            card["reviewNote"]=json!(text(&v["reviewNote"]).chars().take(240).collect::<String>());
        }
        if v["writePaths"].is_array(){card["writePaths"]=v["writePaths"].clone()}
        if can_edit&&v["checks"].is_array(){card["checks"]=v["checks"].clone()}
        card
    }).collect();
    Ok((cwd,commit,review,old))
}
