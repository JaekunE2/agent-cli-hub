use super::*;
pub(super) fn key(t:&V)->&V{
    t["planTarget"].get("id").unwrap_or(&t["id"])
}
pub(super) fn apply(p:&mut V,t:&V,row:&V)->Result<()>{
    let target=&row["planTarget"];
    let current=p["tasks"].as_array_mut().and_then(|list|list.iter_mut().find(|v|v["id"]==target["id"])).ok_or_else(stale)?;
    if current["stage"]!="planned"||!text(&current["termId"]).is_empty()||current["lastRun"].is_object()||
        current["nativeLaunch"].is_object()||current["launchBlock"].is_object()||current["reviewPaused"]==true||
        text(&current["version"])!=text(&t["version"])||!rows(&row["after"]).is_empty()||
        ["title","detail","checks","writePaths"].iter().any(|k|current[*k]!=target[*k]){return Err(stale())}
    for k in ["title","detail","checks","writePaths"]{if let Some(val)=row.get(k){current[k]=val.clone()}}
    current.as_object_mut().ok_or_else(bad)?.remove("aiChoice");
    if row["aiChoice"].is_object(){current["aiChoice"]=row["aiChoice"].clone()}
    current["leaderTurnId"]=t["id"].clone();
    current["autoExclude"]=json!(false);
    Ok(())
}
