use super::*;
use crate::history::{catalog,files};
mod context;
mod activity;
mod images;

pub(crate) fn collect(tid:&str,sid:&str,term:Option<&V>,hooks:V,remote:bool)->V{
    let src=if sid.is_empty(){None}else{catalog::current(sid)};
    let cwd=term.and_then(|t|t["cwd"].as_str()).filter(|s|!s.is_empty()).map(String::from)
        .or_else(||src.as_ref().and_then(catalog::preview).map(|i|i.cwd)).unwrap_or_default();
    let (visited,agents)=activity::rows(list(&hooks["events"]),remote);
    let mut out=json!({"ok":true,"sessionId":sid,"termId":tid,"cwd":if remote{""}else{&cwd},
        "source":hooks["source"],"hookCount":hooks["rawCount"],"visitedFiles":visited,"subagents":agents});
    out["instructions"]=json!(context::instructions(&cwd,remote));
    out["images"]=json!(src.as_ref().and_then(|src|images::read(src,remote)).unwrap_or_default());
    out["plans"]=json!(plans(tid,sid,&cwd,remote));
    let key=if sid.is_empty(){
        term.map(|t|format!("term:{tid}:{}",t["startedAt"])).unwrap_or_default()
    }else{sid.into()};
    let items=crate::store::artifacts::trace(&key).unwrap_or_default();
    out["artifacts"]=V::Array(list(&items["items"]).iter().enumerate().take(30).map(|(i,v)|{
        if remote{json!({"title":format!("산출물 {}",i+1)})}else{v.clone()}
    }).collect());
    out
}
fn plans(tid:&str,sid:&str,cwd:&str,remote:bool)->Vec<V>{
    let Some(rows)=crate::projects::snapshot()else{return vec![]};
    rows.iter().filter(|v|!sid.is_empty()&&list(&v["sessionIds"]).iter().any(|id|id==sid)||
        !tid.is_empty()&&list(&v["termIds"]).iter().any(|id|id==tid)||
        !cwd.is_empty()&&text(&v["cwd"]).eq_ignore_ascii_case(cwd))
    .take(80).map(|v|{
        let tasks=list(&v["tasks"]);
        let done=tasks.iter().filter(|t|t["stage"]=="done").count();
        let goal=if remote{String::new()}else{cut(text(&v["goal"]),220)};
        json!({"id":v["id"],"name":v["name"],"goal":goal,"done":done,"total":tasks.len()})
    }).collect()
}
