use super::*;
fn dispatch(p:&V)->Vec<(usize,V,bool)>{
    let graph=deps::Graph::new(p);
    let items=rows(&p["tasks"]);
    let mut owners=items.iter().filter(|t|t["nativeLaunch"].is_object()||t["dispatchWait"]==true||
        t["stage"]=="doing"||matches!(text(&t["stage"]),"review"|"merge")&&!rows(&t["writePaths"]).is_empty())
        .collect::<Vec<_>>();
    let used=owners.iter().filter(|t|t["nativeLaunch"].is_object()||t["dispatchWait"]==true||
        t["stage"]=="doing"&&t["reviewPaused"]!=true&&(t["reviewStatus"]!="awaiting-input"||
        rows(&t["timeline"]).last().is_some_and(|r|r["phase"]=="reply-queued"))&&
        (t["autoExclude"]!=true||t["lastRun"].is_object())).count();
    let mut free=(p["maxConcurrent"].as_u64().unwrap_or(2).clamp(1,6) as usize).saturating_sub(used);
    let mut slots=vec![];
    let order=items.iter().enumerate();
    for (i,t) in order.clone().filter(|(_,t)|retry::pending(t)).chain(order.filter(|(_,t)|!retry::pending(t))){
        if !allowed(p,t)||!graph.ready(t,true)||t["dispatchWait"]==true{continue}
        if t["stage"]=="planned"&&!graph.children(t).is_empty(){slots.push((i,V::Null,true));continue}
        let wait=if let Some(other)=owners.iter().find(|other|other["id"]!=t["id"]&&scope::overlap(p,t,other)){
            json!({"type":"owner","taskId":other["id"],"message":"같은 경로를 수정하는 작업을 기다리고 있습니다."})
        }else if p["worktreeIsolation"]==true&&text(&t["worktreePath"]).is_empty()&&
            !t["writePaths"].as_array().is_some_and(Vec::is_empty){
            json!({"type":"worktree","message":"지정한 격리 작업 폴더를 먼저 연결하세요."})
        }else if free==0{
            json!({"type":"limit","message":"동시 실행 한도 대기"})
        }else{
            free-=1;
            owners.push(t);
            V::Null
        };
        slots.push((i,wait,false));
    }
    slots
}
pub(super) fn ready(p:&V)->Vec<V>{
    dispatch(p).into_iter().filter(|(_,wait,_)|wait.is_null()).map(|(i,_,rollup)|
        json!({"projectId":p["id"],"taskId":p["tasks"][i]["id"],"_automatic":true,"rollup":rollup,"retry":retry::pending(&p["tasks"][i])})).collect()
}
pub(in crate::projects) fn decorate(p:&mut V){
    if p["autopilot"]!=true&&rows(&p["tasks"]).iter().all(|t|text(&t["leaderTurnId"]).is_empty()){return}
    for (i,wait,_) in dispatch(p){
        if !wait.is_null(){p["tasks"][i]["dispatchWait"]=wait}
    }
}
