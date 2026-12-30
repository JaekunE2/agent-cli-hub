use super::*;

fn defaults(rows:&mut Vec<V>,agy:bool){
    for (agent,id,label) in [("claude","default","Claude Code"),
        ("codex","__cli__:codex","Codex"),("agy","__cli__:agy","Antigravity")]{
        if agent=="agy"&&!agy{continue}
        if crate::store::link::resolve(agent,json!([])).is_err(){continue}
        rows.push(json!({"agent":agent,"id":id,"label":format!("{label} (기본 로그인)"),"default":true}))
    }
}
pub(super) fn apply(rows:&mut Vec<V>,source:&str,t:&V,active:bool,remote:bool,config:&crate::dashboard::Service)->bool{
    let agy=config.agy;
    rows.retain(|v|v["id"]!="default"&&(agy||v["agent"]!="agy")&&(!remote||!s(&v["id"]).contains('@')));
    defaults(rows,agy);
    let cur=t["accountId"].as_str().unwrap_or(s(&t["account"]["id"]));
    let snapshot=quota::snapshot();
    let active_report=if active{snapshot.lookup(source,cur)}else{None};
    let mut best=[None,None];
    let mut top=[0.,0.];
    let mut known=false;
    for (i,row) in rows.iter_mut().enumerate(){
        let agent=s(&row["agent"]);
        let same=agent==source;
        let current=active&&same&&(row["id"]==cur||matches!(cur,""|"default")&&row["default"]==true);
        let report=snapshot.lookup(agent,s(&row["id"]));
        let alias=!current&&same&&report.as_ref().zip(active_report.as_ref()).is_some_and(|(a,b)|a.same(b));
        let m=report.and_then(|r|r.meter("")).unwrap_or_default();
        let used=m.used();
        let score=100.-used.unwrap_or(50.);
        let usable=!m.failed&&!m.limited();
        let limited=m.limited();
        let slot=usize::from(!same);
        let allowed=same||config.switch_cross_agent;
        if allowed&&(used.is_some()||limited||m.failed){known=true}
        if allowed&&usable&&!current&&!alias&&used.is_some()&&score>top[slot]{
            top[slot]=score;
            best[slot]=Some(i);
        }
        if remote&&row["default"]!=true{row["label"]=row["id"].clone()}
        row["sameAccount"]=json!(alias);
        row["current"]=json!(current||alias);
        row["usable"]=json!(usable);
        row["limited"]=json!(limited);
        row["creditOnly"]=json!(limited&&m.credits&&!m.failed);
        row["fiveH"]=json!(m.five);
        row["weekly"]=json!(m.weekly);
        row["score"]=json!(score);
        row["best"]=json!(false);
    }
    if let Some(i)=best[0].or(best[1]){rows[i]["best"]=json!(true)}
    rows.sort_by_key(|r|(r["agent"]!=source,r["current"]!=true||r["sameAccount"]==true));
    known
}
