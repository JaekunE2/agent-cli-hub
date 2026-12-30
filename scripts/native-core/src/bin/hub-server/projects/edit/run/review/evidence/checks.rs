use super::*;
use crate::projects::details::verification;

// A prior verdict is useful only on the same task attempt and trusted test file.
pub(in crate::projects::edit::run::review) fn gate(p:&V,t:&V)->Option<V>{
    let data=crate::history::policy::load("data/verification-runs.json")?;
    if data.is_null(){return Some(V::Null)}
    let all=data.as_array()?;
    let report=verification::report(p,t,false,all)?;
    let mut seen=HashSet::new();
    let mut tests=vec![];
    let mut pass=true;
    let mut head=None;
    let mut timing=V::Null;
    for r in rows(&report["runs"]){
        if r["kind"]!="behavior"||r["older"]==true||!seen.insert(text(&r["group"])){continue}
        let source=all.iter().find(|s|s["id"]==r["id"]&&s["project"]==p["id"]&&s["task"]==t["id"])?;
        let current=source["status"]=="pass"&&verification::current(p,t,source,&mut head);
        if timing.is_null(){
            if let Some(start)=all.iter().find(|s|s["group"]==source["group"]&&s["id"]==source["previousId"]&&
                s["project"]==p["id"]&&s["task"]==t["id"]&&s["status"]=="running"){
                timing=json!({"startedAt":start["createdAt"],"finishedAt":r["createdAt"],
                    "ran":r["status"]=="pass"||r["status"]=="fail","ok":current});
            }
        }
        pass&=current;
        tests.push(json!({"id":r["id"],"behavior":r["criteria"]["behavior"],"status":r["status"],
            "current":current,"at":r["createdAt"]}));
    }
    if tests.is_empty(){return Some(V::Null)}
    Some(json!({"passed":pass,"tests":tests,"timing":timing}))
}
