use super::V;
#[cfg(test)]mod tests;

pub(in crate::history::smart) fn append(rows:&mut Vec<V>,proof:&V){
    let Some(i)=rows.iter().position(|r|r["requestId"]==proof["requestId"])else{
        rows.push(proof.clone());return
    };
    let old=&rows[i];
    if old["channel"]!="terminal"||proof["agent"]!=old["agent"]||!old["reason"].is_null(){return}
    let Some(end)=old["endedAt"].as_i64()else{return};
    let Some(start)=old["startedAt"].as_i64().filter(|t|*t<end)else{return};
    let next=rows.iter().any(|r|r["channel"]=="terminal"&&r["agent"]==old["agent"]&&
        r["startedAt"].as_i64().is_some_and(|at|at>start&&at.abs_diff(end)<=5));
    if !next{return}
    if old["agent"]=="agy"&&old["status"]=="unverified"&&proof["status"]=="done"&&proof["percent"]==100{
        let Some(at)=proof["endedAt"].as_i64().filter(|n|*n>=start.saturating_sub(999)&&*n<=end)else{return};
        let last=old["history"].as_array().and_then(|a|a.last()?["at"].as_i64()).unwrap_or(start);
        if last>end{return}
        let row=&mut rows[i];
        for k in ["status","message","history","percent"]{row[k]=proof[k].clone()}
        let time=at.max(start).max(last);
        row["endedAt"]=time.into();
        if let Some(v)=row["history"].as_array_mut().and_then(|a|a.last_mut()){v["at"]=time.into()}
    }else if old["agent"]=="codex"&&matches!(old["status"].as_str(),Some("stopped"|"answered"))&&proof["steeredAt"]==end&&
        rows.iter().any(|r|r["agent"]=="codex"&&r["channel"]=="terminal"&&r["startedAt"]==end){
        let row=&mut rows[i];
        row["steeredAt"]=end.into();
        row["status"]=proof["status"].clone();
        row["endedAt"]=proof["endedAt"].clone();
        for k in ["message","history","percent"]{
            if !proof["history"][0].is_null(){row[k]=proof[k].clone()}
        }
    }
}
