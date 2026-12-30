use super::*;
pub(in crate::history::extras) fn merge(src:&Source,history:&mut Activity,parent:Option<&V>){
    if let Some(t)=parent{
        let at=t["startedAt"].as_i64().unwrap_or(0);
        for item in &mut history.tasks{
            let start=item["startedAt"].as_i64().unwrap_or(0);
            if item["status"]=="running"&&text(&item["id"]).starts_with("agy-task:")&&
                (!t["exited"].is_null()||start>0&&start<at){
                item["status"]="stopped".into();
                item["finishedAt"]=at.max(t["lastOutputAt"].as_i64().unwrap_or(0)).into();
            }
        }
    }
    let Some(rows)=crate::history::agy::children(src)else{return};
    for row in rows{
        let id=text(&row["targetSessionId"]);
        if let Some(other)=catalog::lookup(id){
            if other.agent!="agy"||other.path.ancestors().nth(5)!=src.path.ancestors().nth(5){continue}
        }
        if let Some(cur)=history.tasks.iter_mut().find(|t|t["targetSessionId"]==id){
            let at=row["startedAt"].as_i64().unwrap_or(0);
            if at>=cur["finishedAt"].as_i64().unwrap_or(0).max(cur["startedAt"].as_i64().unwrap_or(0)){
                cur["status"]=row["status"].clone();
                cur["finishedAt"]=row["finishedAt"].clone();
            }
        }else{history.tasks.push_back(row)}
    }
}
