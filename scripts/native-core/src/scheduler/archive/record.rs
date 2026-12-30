use super::*;
pub(crate) fn record(app:&V,run:&V,kind:&str,file:&V)->Option<V>{
    let action=run["actionId"].as_str()?;
    let mut r=json!({"kind":kind,"path":file["path"],"size":file["size"],"mtimeMs":file["mtimeMs"]});
    let cwd=policy::published(app,&r,action)?;
    let now=crate::usage::millis();
    let prefix=json!([run["runId"],action,cwd,kind,r["path"],r["size"],r["mtimeMs"]]);
    let b=json!({"ref":r,"real":r["path"],"prefix":prefix.to_string(),
        "registration":json!([app["id"],app["createdAt"]]).to_string()});
    r["archive"]=capture::capture(Path::new("data/schedule-results"),&b,now).unwrap_or(json!("failed"));
    Some(r)
}

