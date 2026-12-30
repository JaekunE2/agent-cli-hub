use super::*;
pub(super) async fn process(h:&Hub,k:Kind,q:&V,t:&Target,r:&V,patch:&mut V)->Fetch<Option<&'static str>>{
    let pj=k==Kind::Project;
    if !oid(&r["commit"])||r["cwd"]!=t.cwd||pj&&(t.task["id"]!=r["taskId"]||
        t.task["worktreePath"]!=t.cwd||text(&t.task["version"])!=text(&r["version"])||
        !r["projectVersion"].is_null()&&text(&t.project["currentVersion"])!=text(&r["projectVersion"]))||
        !pj&&(!r["startedAt"].is_u64()||text(&r["sessionId"]).is_empty()){return Ok(Some("stale"))}
    let Some(s)=site::load(&t.cwd,false).await else{return Ok(None)};
    if s.head!=r["commit"]||r["branch"].is_string()&&r["branch"]!=s.branch{return Ok(Some("stale"))}
    let view=checks::read(&s).await?;
    let pull=&view["pull"];
    if pull.is_null(){return Ok(None)}
    if pull["state"]!="OPEN"||pull["url"]!=r["url"]||pull["commit"]!=s.head||
        view["state"]=="different-commit"{return Ok(Some("stale"))}
    if view["state"]=="passed"{return Ok(Some("passed"))}
    if view["state"]!="failed"||!eligible(t)||!site::clean(&s).await{return Ok(None)}
    if target::select(h,pj,q,false).await.map_err(|_|CHANGED)?!=*t||
        site::load(&t.cwd,false).await.as_ref()!=Some(&s){return Err(CHANGED)}
    if !claim_failure(r,patch){return Ok(Some("uncertain"))}
    k.save(r,patch).await?;
    let status=owner::send(h,t,patch).await;
    Ok(Some(status))
}
fn claim_failure(r:&V,patch:&mut V)->bool{
    let event=json!(format!("{}@{}",text(&r["url"]),text(&r["commit"])));
    let mut events=rows(&r["handled"]).to_vec();
    if events.contains(&event){return false}
    events.push(event);
    let n=events.len().saturating_sub(100);
    patch["handled"]=json!(&events[n..]);
    patch["state"]=json!("claimed");
    true
}
#[test]
fn no_duplicate_claim(){
    let a=json!({"commit":"sample","url":"fixture","state":"watching","handled":[]});
    let mut b=a.clone();
    assert!(claim_failure(&a,&mut b));
    assert_eq!(b["state"],"claimed");
    assert!(!claim_failure(&b,&mut b.clone()));
}
