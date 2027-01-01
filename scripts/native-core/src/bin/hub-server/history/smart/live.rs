use super::{V,json};
#[cfg(test)]mod tests;
// Only overlay the live terminal generation. Never infer completion from inactivity.
pub(super) fn apply(out:&mut V,t:&V){
    if out["enabled"]!=true||!t["startedAt"].is_u64(){return}
    let id=&out["currentId"];
    let Some(r)=out["recent"].as_array().and_then(|a|a.iter().position(|r|&r["requestId"]==id))else{return};
    let row=&mut out["recent"][r];
    if !matches!(row["channel"].as_str(),Some("terminal"|"goal"))||row["agent"]!=t["agent"]{return}
    let Some(start)=row["startedAt"].as_u64().filter(|s|Some(*s)>=t["startedAt"].as_u64())else{return};
    if row["channel"]=="terminal"&&t["smartSubmission"]["id"].is_string()&&
        row["requestId"]!=t["smartSubmission"]["id"]{return}
    let end=row["endedAt"].as_u64();
    let aborted=t["turnEndedAt"].as_u64().filter(|_|t["turnAborted"]==true);
    let stop=[t["turnStoppedAt"].as_u64(),aborted].into_iter().flatten()
        .find(|v|*v>0&&*v>=start&&end.is_none_or(|e|*v<=e));
    let exited=t["exited"].as_i64().filter(|_|end.is_none());
    let at=if stop.is_some()||exited.is_some(){
        if matches!(row["status"].as_str(),Some("failed"|"stopped")){return}
        let at=stop.unwrap_or_else(||t["lastOutputAt"].as_u64().unwrap_or(0).max(start));
        row["status"]=json!(if exited.is_some_and(|v|v!=0){"failed"}else{"stopped"});
        row["endedAt"]=json!(at);
        if let Some(o)=row.as_object_mut(){for key in ["confirming","continuing","reason"]{o.remove(key);}}
        if row["percent"]==100{
            let mut prior=V::Null;
            if let Some(list)=row["history"].as_array_mut(){
                list.retain(|v|v["percent"]!=100);
                if let Some(last)=list.last(){prior=last.clone()}
            }
            row["message"]=json!(prior["message"].as_str().unwrap_or(""));
            row["percent"]=prior["percent"].clone();
        }
        at
    }else{
        if end.is_some(){return}
        let status=match t["startupBlock"].as_str(){
            Some("permission"|"confirmation")=>"approval",
            _ if t["needsInput"]==true=>"waiting",
            _ if t["restoring"]==true=>"reconnecting",
            _=>return
        };
        row["status"]=json!(status);
        t["lastOutputAt"].as_u64().unwrap_or(start)
    };
    out["updatedAt"]=json!(at.max(out["updatedAt"].as_u64().unwrap_or(0)));
}

