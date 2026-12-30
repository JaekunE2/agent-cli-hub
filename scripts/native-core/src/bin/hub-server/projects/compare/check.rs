use super::*;
use details::verification;
pub(super) fn row(run:&V,id:&V)->Checked<V>{
    rows(&run["candidates"]).iter().find(|r|r["id"]==*id&&r["state"]=="done"&&r["check"]=="pass"&&
        (run["screen"].is_null()||r["screen"]["passed"]==true)&&r["testDigest"]==run["digest"]&&r["evidenceId"].is_string()&&r["commit"].is_string()).cloned().ok_or_else(stale)
}
pub(super) fn verify(scope:&Scope,v:&V,row:&V,data:&repo::Input)->Checked<V>{
    repo::trusted(scope,v)?;
    if row["testDigest"]!=v["digest"]{return Err(stale())}
    let temp=tempfile::Builder::new().prefix("hub-candidate-").tempdir().map_err(|_|unavailable())?;
    data.write(scope,&row["edits"],temp.path())?;
    let path=s(&v["path"]);
    let bytes=files::read(&temp.path().join(path),128000).ok().flatten().ok_or_else(bad)?;
    if bytes!=data.test.as_bytes(){return Err(stale())}
    let result=verification::candidate_test(temp.path(),path).ok_or_else(||
        err(StatusCode::CONFLICT,"격리된 Node 테스트를 완료하지 못했습니다."))?;
    let mut proof=json!({"project":scope.project,"task":scope.task,"kind":"behavior","status":result["status"],
        "commit":row["commit"],"workspace":scope.cwd,"candidateId":row["id"],"version":v["digest"],
        "scope":scope.basis(),"path":path,"endedAt":now(),"evidence":result["evidence"]});
    proof["evidence"]["command"]=json!(format!("node --permission --test -- {path}"));
    verification::candidate_history(proof)
}
pub(super) fn validate(scope:&Scope,v:&V,target:&V,data:&repo::Input)->Checked<()>{
    if !target.is_null()&&target["commit"]!=repo::render(v,data,&target["edits"],false)?{return Err(stale())}
    prepared(scope,target,data)
}
pub(super) fn prepared(scope:&Scope,target:&V,data:&repo::Input)->Checked<()>{
    use plan::harness;
    if !target.is_null(){
        let edits=target["edits"].as_object().ok_or_else(stale)?;
        if !data.valid(&target["edits"])||rows(&target["files"]).iter().map(s).ne(edits.keys().map(String::as_str)){return Err(stale())}
    }
    if !scope.chat.is_null(){return Ok(())}
    let role=harness::role(harness::task_role(&scope.card)).ok_or_else(denied)?;
    if role["readOnly"]==true||scope.card["apiExecution"]["readOnly"]==true{return Err(denied())}
    if !target.is_null(){
        if !harness::allowed(&role,rows(&target["files"])){return Err(denied())}
    }
    Ok(())
}
