use super::*;
pub(super) fn open(h:&Hub,b:&V)->Result<V>{
    let path=query::folder(text(&b["cwd"]))?;
    let kind=text(&b["kind"]);
    if !matches!(kind,"codex"|"claude"|"agy"|"cursor"){return Err(INVALID)}
    let req=json!({"kind":kind,"cwd":path,"skipPermissions":false,"launchId":secret()?,
        "title":format!("Dot · {}",text(&b["dotName"]))});
    let (code,Json(term))=Handle::current().block_on(crate::launch::run(h.clone(),req,true,false,true));
    if code!=Code::OK||term["existing"]==true{return Err(CHANGED)}
    live(h)?.into_iter().find(|t|t["id"]==term["id"]&&t["startedAt"]==term["startedAt"]&&
        t["agent"]==kind).ok_or(MISSING_TERM)
}
