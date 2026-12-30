use super::*;
fn millis(m:fs::Metadata)->Option<f64>{
    let t=m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?;
    Some(t.as_secs() as f64*1000.+t.subsec_nanos() as f64/1e6)
}
pub fn open(r:&V)->Option<fs::File>{
    let path=Path::new(r["path"].as_str()?);
    let name=path.file_name()?.to_str()?;
    if name.contains([':', '\0'])||name.ends_with([' ','.']){return None}
    let f=file::checked(path,r["size"].as_u64()?)?;
    if millis(f.metadata().ok()?)?!=r["mtimeMs"].as_f64()?{return None}
    Some(f)
}
fn date(v:&V)->Option<i64>{
    Some(chrono::DateTime::parse_from_rfc3339(v.as_str()?).ok()?.timestamp_millis())
}
fn legacy(app:&V,action:&str,old:&V)->Option<V>{
    let name=old["outputView"].as_str()?;
    if name.is_empty()||name.contains(['/', '\\',':'])||name=="."||name==".."{return None}
    let path=Path::new(app["cwd"].as_str()?).join(app["outputs"]["viewDir"].as_str()?).join(name);
    let mut r=json!({"kind":"view","path":path});
    policy::published(app,&r,action)?;
    let m=path.symlink_metadata().ok()?;
    let at=millis(m.clone())?;
    if at<(date(&old["startedAt"])? as f64)||at.floor()>date(&old["finishedAt"])? as f64{return None}
    r["size"]=json!(m.len());r["mtimeMs"]=json!(at);
    Some(r)
}
pub fn lookup(app:&V,run:&V,old:&V)->Option<V>{
    let action=run["targetSnapshot"]["actionId"].as_str()?;
    let mut r=run["appOutput"].clone();
    if r.is_null(){
        if old["status"]!="ok"||old["runId"]!=run["id"]||old["actionId"]!=action{return None}
        r=legacy(app,action,old)?;
    }
    if !r["archive"].is_null()&&!matches!(text(&r["archive"]),"oversize"|"failed"){return None}
    if r["kind"].is_null(){
        r["kind"]=json!("view");
        if policy::published(app,&r,action).is_none(){r["kind"]=json!("data")}
    }
    policy::published(app,&r,action)?;
    open(&r)?;
    Some(json!({"status":"live","skipped":r["archive"],"file":r["path"],"ref":r}))
}
