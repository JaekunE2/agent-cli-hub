use super::*;
use std::collections::HashSet;
mod target;
mod tree;
pub(crate) use tree::read as working_tree;
mod dependencies;
mod execute;
mod history;
mod evidence;
pub(crate) mod artifact;
pub(crate) mod contract;
mod request;
mod submit;
pub(crate) mod external;
pub(crate) use submit::run;
pub(in crate::projects) fn test_digest(root:&std::path::Path,path:&str)->Option<String>{target::digest(root,path)}
pub(in crate::projects) fn candidate_trust(root:&std::path::Path)->Option<V>{target::trust(root)}
pub(in crate::projects) fn candidate_check(root:&std::path::Path,path:&str)->Option<(V,String)>{target::verify(root,path)}
pub(in crate::projects) fn candidate_test(root:&std::path::Path,path:&str)->Option<V>{execute::candidate(root,path)}
pub(in crate::projects) fn candidate_history(row:V)->ResultRun<V>{history::push(row,&V::Null)}
type ResultRun<T>=std::result::Result<T,Reply>;
fn invalid()->Reply{error(StatusCode::BAD_REQUEST,"등록된 신뢰 폴더의 .test.js, .test.cjs 또는 .test.mjs 파일과 기대 동작을 확인하세요.")}
fn conflict()->Reply{error(StatusCode::CONFLICT,"작업 실행, 테스트 파일 또는 버전이 바뀌었습니다. 작업을 다시 여세요.")}
fn scope(p:&V,t:&V)->V{
    let version=rows(&p["versions"]).iter().find(|v|v["number"]==t["version"]).unwrap_or(&V::Null);
    let run=&t["lastRun"];
    let attempt=["apiAttemptId","fileRunId","termId"].into_iter().map(|k|text(&run[k])).find(|v|!v.is_empty());
    json!({"projectVersion":text(&t["version"]),"attempt":attempt.unwrap_or_default(),
        "taskStartedAt":run["startedAt"].as_u64().unwrap_or(0),
        "versionCreatedAt":version["createdAt"].as_u64().unwrap_or(0),"completedCommit":text(&version["completedCommit"])})
}
pub(in crate::projects) fn load(p:&V,t:&V,relay:bool)->Option<V>{
    let data=policy::load("data/verification-runs.json")?;
    if !data.is_null()&&!data.is_array(){return None}
    report(p,t,relay,rows(&data))
}
pub(in crate::projects) fn report(p:&V,t:&V,relay:bool,data:&[V])->Option<V>{
    let scope=scope(p,t);
    let start=scope["taskStartedAt"].as_u64()?.max(scope["versionCreatedAt"].as_u64()?);
    let mut groups=HashSet::new();
    let mut passed=0;
    let mut fail=false;
    let mut running=false;
    let mut runs=vec![];
    let mut snapshot=None;
    for r in data.iter().filter(|r|r["project"]==p["id"]&&r["task"]==t["id"]&&r.get("candidateId").is_none()){
        let fresh=r["createdAt"].as_u64()? >=start;
        let mut row=pick(r,"id project task kind group status createdAt endedAt commit previousId failureOrigin workspaceChanged");
        if row["status"]=="running"&&crate::usage::millis().saturating_sub(r["createdAt"].as_i64()?)>120_000{
            row["status"]=json!("unknown");
        }
        if !relay{
            row["path"]=r["path"].clone();
            if r["workingTree"].is_object(){row["workingTree"]=r["workingTree"].clone()}
            if r["evidence"].is_object(){row["evidence"]=pick(&r["evidence"],"exitCode summary command")}
        }
        row["criteria"]=pick(&r["criteria"],"behavior expected");
        let old=!fresh||r["taskScope"].is_object()&&["projectVersion","taskStartedAt","versionCreatedAt","attempt"]
            .iter().any(|k|r["taskScope"][*k]!=scope[*k])||scope["completedCommit"]!=""&&r["status"]!="running"&&r["commit"]!=scope["completedCommit"];
        row["older"]=json!(old);
        if fresh&&r["kind"]=="behavior"&&groups.insert(text(&r["group"]))&&!old{
            if r["workspace"].is_string()&&matches!(text(&row["status"]),"pass"|"fail")&&
                !current(p,t,r,&mut snapshot){
                row["workspaceChanged"]=json!(true);
            }
            fail|=row["status"]=="fail"&&row["workspaceChanged"]!=true;
            running|=row["status"]=="running";
            if row["status"]=="pass"&&row["workspaceChanged"]!=true{passed+=1}
        }
        runs.push(row);
    }
    let state=if fail{"fail"}else if running{"running"}else if passed>0&&passed==groups.len(){"pass"}else{"unknown"};
    use contract::{EvidenceTier as Tier,lint_false_completion};
    let output=text(&t["lastOutput"]);
    let tier=if state=="pass"{Tier::Verified}else if fail||t["stage"]=="done"||!output.is_empty(){
        Tier::Observed
    }else{Tier::Prepared};
    let warning=!lint_false_completion(output,tier.is_verified()).is_empty();
    Some(json!({"runs":runs,"taskScope":scope,"behavior":state,"evidenceTier":tier.as_str(),"completionWarning":warning}))
}
pub(in crate::projects) fn current(p:&V,t:&V,r:&V,snapshot:&mut Option<Option<V>>)->bool{
    let Some(root)=crate::projects::edit::run::chat_folder(p,t)else{return false};
    let Some(cwd)=root.to_str()else{return false};
    if r["workspace"]!=cwd{return false}
    if !target::verify(&root,text(&r["path"])).is_some_and(|(_,hash)|r["version"]==hash){return false}
    let expected=if r["workingTree"].is_object(){&r["workingTree"]}else{&r["commit"]};
    snapshot.get_or_insert_with(||tree::read(cwd)).as_ref()==Some(expected)&&
        (r["packageFingerprint"].is_null()||dependencies::approved(p,t,&root,text(&r["path"])).is_some_and(|m|r["packageFingerprint"]==m.key))
}
