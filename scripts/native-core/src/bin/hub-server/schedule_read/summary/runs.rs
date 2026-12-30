use super::*;
pub(super) fn add(data:&V,local:bool,add:&mut impl FnMut(V)){
    let active:HashMap<_,_>=rows(&data["schedules"]).iter().filter(|s|s["state"]!="archived")
        .filter_map(|s|Some((s["id"].as_str()?,s))).collect();
    for r in rows(&data["runs"]){
        let Some(s)=r["scheduleId"].as_str().and_then(|id|active.get(id))else{continue};
        let at=["finishedAt","startedAt","createdAt"].iter().find_map(|k|stamp(&r[*k]));
        let mut item=json!({"at":at,"kind":"schedules","id":s["id"],"title":s["name"],
            "run":r["id"],"state":r["status"],"check":r["verificationStatus"],
            "action":r["targetSnapshot"]["actionLabel"]});
        if local&&r["sessionId"].is_string(){
            item["sessionId"]=r["sessionId"].clone();
            item["startedAt"]=json!(stamp(&r["startedAt"]))
        }
        add(item)
    }
}
pub(super) fn attach(data:&V,list:&mut[V]){
    let rows_to_check:Vec<_>=list.iter().filter(|r|r["kind"]=="schedules")
        .map(|r|json!({"id":r["run"]})).collect();
    if rows_to_check.is_empty(){return}
    let mut items=json!({"items":rows_to_check});
    outputs::attach(&mut items,rows(&data["runs"]),false);
    for (row,info) in list.iter_mut().filter(|r|r["kind"]=="schedules").zip(rows(&items["items"])){
        if info["hasAppOutput"]==true{row["result"]=true.into()}
    }
}

