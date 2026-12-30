use super::{V,json};
pub fn record(row:&mut V,p:&V,at:i64){
    let minute=(at-row["startedAt"].as_i64().unwrap_or(at))/60000;
    row["tools"]=json!(row["tools"].as_u64().unwrap_or(0)+1);
    row["activityAt"]=json!(at);
    if row["bins"].is_null(){row["bins"]=json!([])}
    if let Some(bins)=row["bins"].as_array_mut(){
        bins.retain(|v|v["minute"].as_i64().is_some_and(|m|m>minute-24));
        if let Some(b)=bins.last_mut().filter(|b|b["minute"]==minute){
            b["count"]=json!(b["count"].as_u64().unwrap_or(0)+1);
            b["at"]=json!(at)
        }else{bins.push(json!({"minute":minute,"count":1,"at":at}))}
    }
    let name=p["name"].as_str().unwrap_or("");
    if p["type"]!="function_call"||name!="update_plan"&&!name.ends_with("__update_plan"){return}
    let parsed=p["arguments"].as_str().and_then(|s|serde_json::from_str::<V>(s).ok());
    let args=parsed.as_ref().unwrap_or(&p["arguments"]);
    if let Some(plan)=args["plan"].as_array().filter(|p|!p.is_empty()){
        if !plan.iter().all(|v|matches!(v["status"].as_str(),Some("completed"|"in_progress"|"pending"))){return}
        let done=plan.iter().filter(|v|v["status"]=="completed").count();
        let total=plan.len();
        if row["steps"]["done"]==done&&row["steps"]["total"]==total{return}
        row["steps"]=json!({"done":done,"total":total,"at":at});
        if let Some(history)=row["history"].as_array_mut(){
            if history.len()>=32{history.remove(0);}
            history.push(json!({"at":at,"percent":null,"message":format!("계획 {done}/{total} 완료")}));
        }
    }
}
