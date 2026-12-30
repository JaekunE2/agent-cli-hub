use super::*;
pub fn lookup(dir:&Path,app:&V,run:&V,old:&V,now:i64)->Option<V>{
    let snap=&run["targetSnapshot"];
    if run["status"]!="succeeded"||!app["id"].is_string()||app["id"]!=snap["appId"]{return None}
    let r=&run["appOutput"];
    if !r["archive"].is_object(){return existing::lookup(app,run,old)}
    let cwd=policy::published(app,r,snap["actionId"].as_str()?)?;
    let prefix=json!([run["id"],snap["actionId"],cwd,r["kind"],r["path"],r["size"],r["mtimeMs"]]);
    let b=json!({"ref":r,"prefix":prefix.to_string(),
        "registration":json!([app["id"],app["createdAt"]]).to_string()});
    name::lookup(dir,&b,now)
}
