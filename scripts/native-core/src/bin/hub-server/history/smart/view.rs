use super::{V,json};
mod attempts;
#[cfg(test)]mod tests;
pub fn summary(id:&str,book:V,goal:Option<V>,rev:u64)->V{
    let stamp=book["updatedAt"].as_i64().unwrap_or(0);
    let enabled=book["enabled"]==true;
    let mut out=json!({"available":true,"key":id,"enabled":enabled,"recent":[],
        "storeUpdatedAt":stamp,"updatedAt":stamp});
    if !enabled{return out}
    let mut rows=vec![];
    for r in book["recent"].as_array().into_iter().flatten().filter(|r|r["requestId"].is_string()){
        let mut row=json!({"history":[]});
        for key in ["requestId","agent","channel","startedAt","endedAt","steeredAt","status","reason","percent",
                    "message","steps","activityAt","tools","bins","iteration","roundTimes","waits","waitingSince","partialWaits","deliveredAt","toolCountsVersion"]{
            if let Some(v)=r.get(key){row[key]=v.clone()}
        }
        if let Some(items)=r["history"].as_array(){
            row["history"]=V::Array(items.iter().map(|e|json!({"at":e["at"],"percent":e["percent"],
                "message":e["message"].as_str().unwrap_or_default()})).collect())
        }
        if let Some(a)=activity(&r["activity"]){row["activity"]=a}
        if !r["usage"].is_null(){
            row["usage"]=json!({"tokens":r["usage"]["tokens"].as_u64(),"usd":r["usage"]["usd"].as_f64()});
        }
        if (r["candidate"].is_string()||r["confirming"]==true)&&r["endedAt"].is_null(){row["confirming"]=json!(true)}
        rows.push(row)
    }
    attempts::group(&mut rows,&book);
    if let Some(r)=goal.and_then(|new|super::merge::overlay(&mut rows,&book["currentId"],new)){
        out["currentId"]=r["requestId"].clone();
        out["updatedAt"]=json!(stamp.max(r["changedAt"].as_i64().unwrap_or(0)).saturating_add_unsigned(rev));
        rows.insert(0,r)
    }else{out["currentId"]=attempts::select(&rows,&book["currentId"])}
    out["recent"]=V::Array(rows);
    if let Some(t)=book["timings"].as_array(){
        out["timings"]=V::Array(t.iter().take(21).map(|v|json!({"startedAt":v["startedAt"],"endedAt":v["endedAt"],
            "agent":v["agent"],"channel":v["channel"],"waitMs":v["waitMs"],"phase":v["phase"]})).collect())
    }
    out
}
fn activity(v:&V)->Option<V>{
    v.as_object()?;
    let mut a=json!({});
    if let Some(n)=v["contextPct"].as_u64().filter(|n|*n<=100){a["contextPct"]=json!(n)}
    if let Some(n)=v["testing"].as_u64(){a["testing"]=json!(n)}
    if let Some((done,total))=v["plan"]["done"].as_u64().zip(v["plan"]["total"].as_u64()).filter(|(n,m)|n<=m&&*m>0){
        a["plan"]=json!({"done":done,"total":total})
    }
    if v["moreChecks"]==true{a["moreChecks"]=json!(true)}
    if let Some(checks)=v["checks"].as_array(){
        a["checks"]=V::Array(checks.iter().skip(checks.len().saturating_sub(12)).map(crate::history::work::evidence::summary).collect())
    }
    Some(a)
}
