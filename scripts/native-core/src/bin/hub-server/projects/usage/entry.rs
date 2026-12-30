use super::*;

// Keep project-owned metadata and unknown fields. A moved session, invalid
// ledger or conflicting agent cannot be repaired by replaying a transcript.
pub(super) fn merge(link:&mut V,sid:&str)->bool{
    if !link["ids"].as_array().is_some_and(|rows|rows.iter().any(|s|s==sid)){return false}
    let ledger=&link["tokenLedger"];
    if !(ledger.is_null()||ledger.is_object()){return false}
    let prev=&ledger[sid];
    if !(prev.is_null()||prev.is_object()){return false}
    let Some((agent,amounts))=cost::entry(sid,prev)else{return false};
    if [&link["agents"][sid],&prev["agent"]].into_iter().any(|v|
        !v.is_null()&&*v!="unknown"&&*v!=""&&*v!=agent){return false}
    let task=&link["tasks"][sid];
    if task.is_string()&&prev["taskId"].is_string()&&task!=&prev["taskId"]{return false}
    let mut row=if prev.is_object(){prev.clone()}else{json!({})};
    row["agent"]=agent.into();
    if let Some(id)=task.as_str(){row["taskId"]=id.into()}
    if let Some(account)=link["accounts"][sid].as_str(){row["accountId"]=account.into()}
    for k in ["input","output","cacheRead","cacheWrite","total"]{
        if !prev[k].is_null()&&!prev[k].is_u64(){return false}
        row[k]=amounts[k].clone()
    }
    if row["total"]==0{row["reported"]=true.into()}
    else if let Some(m)=row.as_object_mut(){m.remove("reported");}
    if row==*prev{return false}
    row["updatedAt"]=crate::usage::millis().into();
    link["tokenLedger"][sid]=row;
    true
}
