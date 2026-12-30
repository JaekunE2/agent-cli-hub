use super::*;
pub(in crate::projects::details) fn load(p:&V,t:&V,relay:bool,q:&Params,link:&V,hidden:&HashSet<&str>,token:&str)->Option<V>{
    let run=&t["lastRun"];
    let private=["lastSessionId","apiChatId"].iter().any(|k|hidden.contains(text(&t[*k])))||
        hidden.contains(text(&run["apiChatId"]));
    let output=if t["stage"]=="doing"||private{""}else{text(&t["lastOutput"])};
    let mut res=json!({"stage":t["stage"],"reviewStatus":t["reviewStatus"],"note":t["reviewNote"],
        "startedAt":run["startedAt"],"termId":run["termId"],"responseReceived":!output.is_empty(),
        "output":output.chars().take(6000).collect::<String>(),"source":"unknown","files":[],"total":0});
    if !private&&output.is_empty()&&matches!(text(&t["stage"]),"review"|"merge"|"done")&&
        run["startedAt"].as_u64().is_some_and(|n|n>0)&&run["agent"].is_string(){
        if let Some(sid)=session(t,link,hidden){
            let target=json!({"sessionId":sid,"agent":run["agent"],"startedAt":run["startedAt"]});
            if let Some(last)=crate::projects::edit::run::extract(&target,token){
                if run["endedAt"].as_u64().is_none_or(|end|last["at"].as_u64().is_some_and(|at|at<=end)){
                    res["output"]=json!(text(&last["answer"]).chars().take(6000).collect::<String>());
                    res["responseReceived"]=json!(true);
                }
            }
        }
    }
    let proof=verification::load(p,t,relay)?;
    if let Some(last)=rows(&proof["runs"]).first(){
        res["verification"]=json!({"status":last["status"],"at":last["createdAt"],
            "behavior":last["criteria"]["behavior"],"older":last["older"]});
    }
    if q.get("changes").is_some_and(|v|v=="1"){
        let ver=rows(&p["versions"]).iter().find(|v|v["number"]==t["version"]).unwrap_or(&V::Null);
        let cwd=if !text(&ver["snapshotId"]).is_empty(){text(&ver["workspace"])}
            else if !text(&t["worktreePath"]).is_empty(){text(&t["worktreePath"])}else{text(&p["cwd"])};
        if crate::projects::plan::snapshot::attach(p,t,text(&run["fileRunId"]),&mut res){
            return Some(res)
        }else if let Some((count,files))=crate::projects::git::changes(cwd){
            res["source"]=json!("working-tree");
            res["files"]=V::Array(files);
            res["total"]=json!(count);
            if !relay{res["previewCwd"]=json!(cwd)}
        }else{res["fileError"]=json!("작업 폴더의 Git 변경 내역을 열 수 없습니다.")}
    }
    Some(res)
}
