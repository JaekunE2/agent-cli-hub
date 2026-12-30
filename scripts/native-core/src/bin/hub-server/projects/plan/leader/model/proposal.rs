use super::*;
pub(super) fn fill(p:&V,t:&mut V,d:&build::Draft,v:V,token:&str)->Result<()>{
    let request=v.get("versionRequest").map_or(Some(""),V::as_str).ok_or_else(bad)?;
    let version=if request.is_empty(){None}
        else{Some(snapshot::propose(p,text(&t["version"]),request)?)};
    let result=if version.is_some()&&v["tasks"].as_array().is_some_and(Vec::is_empty){v}
        else{response::parse(d,v,token)?};
    let tasks=rows(&result["tasks"]);
    if let Some(num)=version{
        if tasks.iter().any(|r|r["planTarget"].is_object()){return Err(bad())}
        t["versionProposal"]=json!(num);
    }else if !d.commit.is_empty()||!d.cwd.is_empty()&&d.cwd!=text(&p["cwd"])&&
        rows(&p["versions"]).iter().any(|v|v["number"]==t["version"]&&text(&v["workspace"]).is_empty()){
        return Err(fail(StatusCode::CONFLICT,"보관된 버전은 새 버전으로 연 뒤 작업하세요."))
    }
    let files=if d.commit.is_empty(){approved::capture(&d.cwd,tasks).ok_or_else(stale)?}
        else{json!({"commit":d.commit,"cwd":d.cwd})};
    t["blueprint"]=json!({"tasks":tasks,"revision":d.p["revision"],"executor":d.target,"files":files,
        "basis":basis::capture(p,&t["version"]),"nativeBasis":true});
    Ok(())
}
