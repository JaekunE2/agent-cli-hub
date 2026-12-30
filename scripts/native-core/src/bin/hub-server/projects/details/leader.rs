use super::*;
use crate::projects::plan::leader::display;
mod delta;
mod live;
use std::collections::HashSet;
use crate::projects::attention::waiting;
pub(super) fn load(p:&V,link:&V,q:&Params,relay:bool,hidden:&HashSet<&str>,token:&str,terms:&[V])->V{
    let compact=q.get("compact").is_some_and(|x|x=="1");
    let history=rows(&link["leaderTurns"]);
    let waiting=rows(&p["tasks"]).iter().filter(|t|waiting(t)).map(|t|text(&t["id"])).collect::<Vec<_>>();
    let mut unowned=waiting.iter().copied().collect::<HashSet<_>>();
    let mut turns=vec![];
    let mut keys=vec![];
    let mut pending=vec![];
    for (i,t) in history.iter().rev().enumerate(){
        let mut pin=false;
        let ids=rows(&t["taskIds"]).iter().filter_map(V::as_str).collect::<Vec<_>>();
        for id in &ids{if unowned.remove(id){pin=true}}
        let plan=t["blueprint"].is_object();
        if !pin&&i>=80&&!plan{continue}
        if plan{pending.push(&t["id"])}
        if !text(&t["reply"]).is_empty(){keys.push(tag(&json!([t["id"],t["reply"],t["planRevision"],t["state"]])))}
        turns.push(if compact{
            let cards=ids.into_iter().map(|id|json!({"id":id})).collect::<Vec<_>>();
            json!({"cards":cards})
        }else{display::describe(p,link,t)});
    }
    live::attach(p,link,&mut turns,&mut keys,hidden,token,terms);
    turns.reverse();keys.reverse();pending.reverse();
    let mut res=display::summary(p,link,relay);
    res["replyKeys"]=json!(keys);
    if let Some(id)=q.get("receipt"){
        res["receipt"]=display::receipt(p,history,id,q.get("version").map(String::as_str).unwrap_or(""))
    }
    if compact{
        res["summary"]=json!({"pending":pending,"planning":display::active(p).is_some(),"count":history.len(),
            "visibleCount":turns.len(),"waitingIds":waiting});
    }else{res["turns"]=V::Array(turns)}
    let stamp=tag(&res);
    if q.get("since")==Some(&stamp){return json!({"turnsRevision":stamp,"unchanged":true,"receipt":res["receipt"]})}
    if !compact&&q.get("delta").is_some_and(|x|x=="1"){
        delta::add(&mut res,text(&p["id"]),relay,&stamp,q.get("since"));
    }
    res["turnsRevision"]=json!(stamp);
    res
}
