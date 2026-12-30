use super::*;
mod pulls;
fn classify(v:&V)->&'static str{
    let result=v["conclusion"].as_str().unwrap_or(text(&v["state"])).to_ascii_uppercase();
    match result.as_str(){
        "FAILURE"|"ERROR"|"TIMED_OUT"|"ACTION_REQUIRED"|"STARTUP_FAILURE"=>"failed",
        "SUCCESS"|"SKIPPED"|"NEUTRAL"=>"passed",
        "PENDING"|"QUEUED"|"IN_PROGRESS"|"WAITING"=>"pending",
        "" if matches!(text(&v["status"]),"queued"|"in_progress"|"waiting"|"requested"|"pending")=>"pending",
        _=>"uncertain"
    }
}
fn checks(test:&V,key:&str,secret:&str)->Fetch<Vec<V>>{
    let items=test[key].as_array().ok_or(BAD)?;
    let mut list=vec![];
    if test["total_count"].as_u64().is_some_and(|n|n>items.len() as u64){
        list.push(json!({"name":"추가 CI 검사","status":"uncertain"}));
    }
    for v in items{
        let name=v["name"].as_str().or(v["context"].as_str()).unwrap_or("CI");
        let label=clean(name,secret).chars().filter(|c|!c.is_control()).take(140).collect::<String>();
        list.push(json!({"name":label,"status":classify(v)}));
    }
    Ok(list)
}
pub(super) async fn read(s:&Site)->Fetch<V>{
    let Some(r)=pulls::find(s).await?else{return Ok(unavailable("현재 브랜치의 PR을 찾을 수 없습니다."))};
    let sha=text(&r["commit"]);
    if !oid(&r["commit"]){return Err(BAD)}
    let fetch=|kind:&str|format!("/commits/{sha}/{kind}?per_page=100");
    let checks_path=fetch("check-runs");
    let status_path=fetch("status");
    let (tests,combined)=tokio::try_join!(client::get(s,&checks_path),client::get(s,&status_path))?;
    let mut all=checks(&tests,"check_runs","")?;
    all.extend(checks(&combined,"statuses","")?);
    let state=if sha!=s.head{"different-commit"}else{aggregate(&all)};
    all.truncate(100);
    Ok(json!({"state":state,"checks":all,"pull":r}))
}
#[test]
fn github_check_order(){
    let v=json!({"check_runs":[{"conclusion":"success"},{"state":"error"}],"total_count":3});
    let list=checks(&v,"check_runs","").unwrap();
    assert_eq!(aggregate(&list),"failed");
    assert_eq!(aggregate(&list[..2]),"uncertain");
    assert_eq!(aggregate(&list[1..2]),"passed");
    assert_eq!(aggregate(&[]),"no-checks");
}
