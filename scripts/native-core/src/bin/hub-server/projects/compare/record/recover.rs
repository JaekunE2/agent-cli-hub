use super::*;
pub(super) fn history()->Vec<V>{
    File::open("data/verification-runs.json").ok().and_then(|file|file.read().ok().flatten())
        .and_then(|v|if let V::Array(rows)=v{Some(rows)}else{None}).unwrap_or_default()
}
pub(super) fn from_history(scope:&Scope,v:&mut V){
    v["state"]=json!("interrupted");
    if !scope.matches(v)||v["native"]!=1{return}
    let history=if v["screen"].is_null(){history()}else{vec![]};
    let mut ready=true;
    let Some(items)=v["candidates"].as_array_mut()else{return};
    for row in items{
        if row["state"]=="checking"&&row["commit"].is_string(){
            if let Some(r)=history.iter().find(|r|r["project"]==scope.project&&r["task"]==scope.task&&
                r["candidateId"]==row["id"]&&r["workspace"]==scope.cwd&&r["commit"]==row["commit"]&&
                r["version"]==row["testDigest"]&&r["scope"]==scope.basis()&&
                matches!(s(&r["status"]),"pass"|"fail")){
                row["check"]=r["status"].clone();
                row["evidenceId"]=r["id"].clone();
                row["testSummary"]=r["evidence"]["summary"].clone();
                row["state"]=json!("done");
            }
        }
        if !matches!(s(&row["state"]),"done"|"failed"){ready=false}
    }
    if ready{v["state"]=json!("done")}
}
