use super::*;
use crate::projects::details::verification;
pub(super) fn record(p:&V,b:&V,num:&str,scope:&str,token:&str)->Result<V>{
    let run=&b["sourceFileRun"];
    let current=rows(&p["fileRuns"]).iter().find(|r|r["id"]==run["id"]);
    let mut tasks=vec![];
    let mut summaries=view::children::collect(p);
    for t in rows(&p["tasks"]){
        if !current.map_or(text(&t["version"])==scope,|r|t["id"]==r["taskId"]){continue}
        let start=run["phase"]=="start";
        let result=verification::load(p,t,true);
        let mut item=view::pick(t,"id title stage");
        if start{item["stage"]=json!("doing")}
        else if let Some(v)=summaries.remove(text(&t["id"])){item["childResults"]=v}
        let output=if start||run.is_object()&&t["lastRun"]["fileRunId"]!=run["id"]{""}else{text(&t["lastOutput"])};
        item["output"]=json!(clean(output,token).chars().take(6000).collect::<String>());
        item["runId"]=current.map_or_else(||t["lastRun"]["fileRunId"].clone(),|r|r["id"].clone());
        item["source"]=json!(if start{"start"}else{"unknown"});
        item["files"]=json!([]);
        item["total"]=json!(0);
        if !start{
            let id=text(&item["runId"]).to_owned();
            changes::attach(p,t,&id,&mut item);
        }
        if !run.is_object(){
            if let Some(r)=result.as_ref().and_then(|v|rows(&v["runs"]).first()){
                item["verification"]=view::pick(r,"status older failureOrigin workspaceChanged");
                if let Some(proof)=result.as_ref(){
                    item["verification"]["evidenceTier"]=proof["evidenceTier"].clone();
                }
            }
        }
        tasks.push(item)
    }
    Ok(json!({"number":num,"savedAt":crate::usage::millis(),"tasks":tasks}))
}
pub(super) fn view(p:&V,item:&V,token:&str)->V{
    if !item.is_object(){return V::Null}
    let mut out=view::pick(item,"number savedAt");
    let mut tasks=vec![];
    for t in rows(&item["tasks"]){
        let source=rows(&p["tasks"]).iter().find(|r|r["id"]==t["id"]);
        let mut row=view::pick(t,"id title stage runId source total fileError");
        let private=source.is_some_and(|r|!text(&r["lastSessionId"]).is_empty()&&
            crate::history::policy::read().is_none_or(|policy|policy.hidden.contains(text(&r["lastSessionId"]))));
        if !private{row["output"]=json!(clean(text(&t["output"]),token))}
        row["verification"]=t["verification"].clone();
        if t["childResults"].is_object(){row["childResults"]=t["childResults"].clone()}
        row["files"]=t["files"].clone();
        tasks.push(row)
    }
    out["tasks"]=V::Array(tasks);
    out
}
