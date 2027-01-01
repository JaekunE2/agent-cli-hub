use super::*;
// Keep server-observed evidence on disk. A board draft has no authority to forge a run.
pub(super) fn prior(task:&mut V,old:&V,changed:bool)->Result<()>{
    let stage=task["stage"].clone();
    if task["writePaths"]!=old["writePaths"]&&old["stage"]!="planned"&&old["reviewPaused"]!=true{return Err(FROZEN)}
    let mut prior=old.clone();
    let map=prior.as_object_mut().ok_or(IO)?;
    for k in ["checks","writePaths","apiExecution","prerequisites","serviceTier"]{
        if task.get(k).is_none(){map.remove(k);}
    }
    let dirty=changed||["title","detail","checks","writePaths","after","agent","account","role","model","effort","serviceTier","parentId","apiExecution"]
        .iter().any(|k|task[*k]!=old[*k]);
    if dirty{
        let mut times=rows(&old["earlyTimes"]).to_vec();
        for gate in rows(&old["earlyReview"]){
            if let (Some(at),Some(end))=(gate["startedAt"].as_u64(),gate["finishedAt"].as_u64()){
                if at>0&&at<=end{times.push(json!({"at":at,"end":end}))}
            }
        }
        if !times.is_empty(){map.insert("earlyTimes".into(),json!(times[times.len().saturating_sub(24)..]));}
        for k in ["aiChoice","checkProof","checkResults","testTimes","earlyReview","launchBlock"]{map.remove(k);}
        if let Some(run)=map.get_mut("lastRun").filter(|r|r["autoModel"]==true){run["selectionStale"]=json!(true)}
    }
    if stage!=old["stage"]{
        for k in ["reviewRun","mergeRun","dispatchWait","scopeAlert","launchBlock"]{map.remove(k);}
        if stage=="planned"{for k in ["checkProof","checkResults","testTimes","reviewExecution"]{map.remove(k);}}
        if old["stage"]=="review"&&stage=="doing"{task["reviewPaused"]=json!(true)}
    }
    if task["autoExclude"]==true||task["writePaths"]!=old["writePaths"]{map.remove("dispatchWait");}
    for (k,v) in task.as_object().ok_or(INVALID)?{
        match k.as_str(){
            "handoff"|"cardReplyChanges"|"timeline"|"earlyTimes"|"lastSessionId"|"worktreePath"|"lastOutput"|"mergeCommit"|"retryCount"|"mergeApprovalNote"=>{},
            "reviewStatus"|"reviewPaused"|"reviewNote" if stage==old["stage"]=>{},
            _=>{map.insert(k.clone(),v.clone());}
        }
    }
    *task=prior;
    Ok(())
}
