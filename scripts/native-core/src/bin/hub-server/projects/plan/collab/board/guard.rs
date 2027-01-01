use super::*;
use crate::projects::{details::verification::contract::{detect_sibling_overlaps,handoff_risk_scan},
    edit::run::{chat_folder,writer::key}};

fn targets(p:&V,t:&V)->Vec<String>{
    let Some(dir)=chat_folder(p,t)else{return vec![]};
    rows(&t["writePaths"]).iter().map(|v|key(&dir.join(text(v)))).collect()
}
pub(super) fn blocked(c:&Room,t:&V)->bool{
    let paths=targets(c.p,t);
    !paths.is_empty()&&rows(&c.p["tasks"]).iter().any(|r|r["id"]!=t["id"]&&r["stage"]!="done"&&
        (r["stage"]!="planned"||c.b["claims"][text(&r["id"])].is_object())&&
        targets(c.p,r).iter().any(|x|paths.iter().any(|y|x.starts_with(y)||y.starts_with(x))))
}
fn risky(task:&V,refs:&V)->bool{
    let paths=rows(&task["writePaths"]).iter().chain(rows(refs).iter().map(|r|&r["path"]))
        .filter_map(V::as_str).collect::<Vec<_>>();
    handoff_risk_scan(&paths,&[])["safe"]!=true
}
pub(in crate::projects::plan::collab) fn handoff(task:&V,msg:&V)->Result<()>{
    if risky(task,&msg["contextRefs"]){return Err(error(StatusCode::CONFLICT,"SENSITIVE_HANDOFF",
        "민감하거나 작업 폴더를 벗어나는 경로를 제외하고 위임하세요."))}
    Ok(())
}
pub(super) fn warnings(c:&Room,out:&mut V){
    let planned=rows(&c.p["tasks"]).iter().filter(|t|t["stage"]!="done")
        .map(|t|(text(&t["id"]).to_owned(),targets(c.p,t))).collect();
    for row in detect_sibling_overlaps(&planned){
        for id in rows(&row["agents"]){out["tasks"][text(id)]["overlap"]=json!(true)}
    }
    for task in rows(&c.p["tasks"]){
        let slot=&mut out["tasks"][text(&task["id"])];
        if risky(task,&V::Null){slot["sensitive"]=json!(true)}
        if blocked(c,task){slot["blocked"]=json!(true)}
    }
}
