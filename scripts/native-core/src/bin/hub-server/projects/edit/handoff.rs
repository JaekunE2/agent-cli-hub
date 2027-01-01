use super::*;
#[cfg(test)] mod tests;

const STEPS:[&str;4]=["waiting","delivered","confirmed","received"];

pub(super) fn plan(t:&mut V,eligible:bool){
    if t["stage"]!="planned"{return}
    if !eligible{
        if t["handoff"]["pending"]==true{
            if let Some(map)=t.as_object_mut(){map.remove("handoff");}
        }
        return
    }
    if t["handoff"]["pending"]!=true{
        t["handoff"]=json!({"pending":true,"history":[{"phase":"waiting","at":now()}]});
    }
}

// Run only after the launch has actually been accepted. A resumed terminal
// identity on its own is not evidence that this input was consumed.
pub(super) fn accepted(t:&mut V,delivered:bool,confirmed:bool){
    let r=&t["lastRun"];
    if r["automatic"]!=true{
        if let Some(map)=t.as_object_mut(){map.remove("handoff");}
        return
    }
    let Some(start)=r["startedAt"].as_u64()else{return};
    let at=t["handoff"]["history"][0]["at"].as_u64()
        .filter(|&at|t["handoff"]["pending"]==true&&at>0&&at<=start)
        .unwrap_or_else(||r["at"].as_u64().unwrap_or(start).min(start));
    t["handoff"]=json!({"runId":r["runId"],"history":[{"phase":"waiting","at":at}]});
    if confirmed{confirm(t)}else if delivered{advance(t,2)}
}

pub(super) fn confirm(t:&mut V){advance(t,3)}
pub(super) fn received(t:&mut V){advance(t,4)}

fn advance(t:&mut V,count:usize){
    let r=&t["lastRun"];
    if r["automatic"]!=true||text(&r["runId"]).is_empty()||r["runId"]!=t["handoff"]["runId"]{return}
    let start=r["startedAt"].as_u64().unwrap_or_default();
    let Some(list)=t["handoff"]["history"].as_array_mut()else{return};
    if list.is_empty()||list.len()>=count{return}
    let at=now().max(start).max(list.last().and_then(|v|v["at"].as_u64()).unwrap_or_default());
    for phase in &STEPS[list.len()..count]{
        list.push(json!({"phase":phase,"at":at}));
    }
}
