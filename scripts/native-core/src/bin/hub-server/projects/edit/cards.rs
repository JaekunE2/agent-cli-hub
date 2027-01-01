use super::*;
mod merge;
pub(super) mod timeline;
pub(super) fn merge(p:&V,b:&V,old:&V,mut list:V)->Result<V>{
    let tasks=list.as_array_mut().ok_or(INVALID)?;
    let prior=rows(&old["tasks"]).iter().map(|t|(text(&t["id"]),t)).collect::<HashMap<_,_>>();
    let changed=["agent","account","serviceTier","autoModel","goal","decisions"].iter().any(|k|p[*k]!=old[*k]);
    for (task,input) in tasks.iter_mut().zip(rows(&b["tasks"])){
        let prev=prior.get(text(&task["id"])).copied().unwrap_or(&V::Null);
        if !(settings::choice(task,input,true).is_some()&&input["after"].is_array()&&
            matches!(text(&input["stage"]),"planned"|"doing"|"review"|"merge"|"done")){return Err(INVALID)}
        if input.get("termId").is_some_and(|v|!v.is_string())||input["id"].as_str().is_some_and(|s|s.chars().any(char::is_control)){return Err(INVALID)}
        let term=text(&input["termId"]);
        if !term.is_empty()&&!rows(&p["termIds"]).contains(&input["termId"]){return Err(INVALID)}
        task["termId"]=json!(term);
        task["stage"]=input["stage"].clone();
        task["role"]=json!(match text(&input["role"]).trim(){
            r@("plan"|"dev"|"test"|"review"|"ops")=>r,_=>""
        });
        task["autoExclude"]=json!(input["autoExclude"]==true);
        if let Some(api)=input.get("apiExecution").filter(|a|!a.is_null()){
            task["apiExecution"]=settings::api(api).ok_or(INVALID)?;
        }else if prev.is_null()&&task["stage"]=="planned"&&task["agent"]==""&&
            text(&task["account"]).is_empty()&&task["model"]==""&&input.get("apiExecution").is_none(){
            let target=&p["execution"]["card"];
            if target.is_object(){
                if matches!(text(&target["agent"]),"local"|"claude-api"){task["apiExecution"]=target.clone()}
                else{
                    for k in ["agent","account","model","effort","serviceTier"]{
                        if let Some(v)=target.get(k){task[k]=v.clone()}
                    }
                }
            }
        }
        if (task["serviceTier"]!=prev["serviceTier"]||task["model"]!=prev["model"])&&
            !settings::tier::supported(task){return Err(INVALID)}
        if prev.is_object(){merge::prior(task,prev,changed)?;}
        super::super::plan::choices::attach(p,task);
    }
    timeline::update(tasks,&prior,p);
    Ok(list)
}
