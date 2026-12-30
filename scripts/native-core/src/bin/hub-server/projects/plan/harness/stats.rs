use super::*;
fn count(row:&mut V,ok:bool,n:u64){
    row["done"]=json!(row["done"].as_u64().unwrap_or(0)+1);
    row["firstPass"]=json!(row["firstPass"].as_u64().unwrap_or(0)+u64::from(ok));
    if row["roleId"].is_string(){row["retries"]=json!(row["retries"].as_u64().unwrap_or(0).saturating_add(n))}
}
pub(super) fn summarize()->V{
    let mut r=json!({});
    let Some(all)=store::read()else{return r};
    for p in all.iter(){
        for t in rows(&p["tasks"]).iter().filter(|v|v["stage"]=="done"){
            let role=task_role(t);
            let n=t["retryCount"].as_u64().unwrap_or(0);
            let ok=n==0&&!text(&t["reviewNote"]).contains("수정 재시도");
            let last=&t["lastRun"];
            let agent=[last,t,p].iter().map(|v|text(&v["agent"])).find(|s|!s.is_empty()).unwrap_or("codex");
            let base=if p["autoModel"]==true{&t["aiChoice"]}else{p};
            let model=[last,t,base].iter().map(|v|text(&v["model"])).find(|s|!s.is_empty()).unwrap_or("default");
            r[role]["roleId"]=json!(role);
            count(&mut r[role],ok,n);
            let item=&mut r[role]["models"][format!("{agent}/{model}")];
            item["agent"]=json!(agent);
            item["model"]=json!(model);
            count(item,ok,n);
        }
    }
    r
}
