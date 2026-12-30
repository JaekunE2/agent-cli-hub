use super::*;
fn digest(v:&V)->String{crate::schedule::storage::digest(v.to_string().as_bytes())}
pub(super) fn capture(p:&V,version:&V)->V{
    let mut config=p.clone();
    if let Some(m)=config.as_object_mut(){
        for key in ["revision","updatedAt","tasks","versions","termIds","fileRuns"]{m.remove(key);}
    }
    let versions=rows(&p["versions"]);
    let active=versions.iter().find(|v|v["number"]==*version);
    let cards=rows(&p["tasks"]).iter().filter(|r|text(&r["version"])==text(version))
        .map(|r|{
            let mut v=r.clone();
            if let Some(m)=v.as_object_mut(){m.remove("lastOutput");m.remove("lastSessionId");}
            v
        }).collect::<Vec<_>>();
    let all=versions.iter().map(|v|&v["number"]).collect::<Vec<_>>();
    json!({"목표·설정":digest(&config),"기준 버전":digest(&json!([all,active])),"작업 카드":digest(&V::Array(cards))})
}
pub(super) fn explain(p:&V,t:&V,reasons:&mut Vec<&'static str>){
    let plan=&t["blueprint"];
    if plan["revision"]==p["revision"]&&t["decisionVersion"]==approved::decision(p){return}
    if plan["nativeBasis"]!=true{reasons.push("프로젝트");return}
    let current=capture(p,&t["version"]);
    for key in ["목표·설정","기준 버전","작업 카드"]{
        if current[key]!=plan["basis"][key]{reasons.push(key)}
    }
}
