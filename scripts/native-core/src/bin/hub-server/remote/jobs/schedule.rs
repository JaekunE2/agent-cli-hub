use super::*;
mod plan;
pub(super) use plan::preview;
fn queue(st:&V)->Vec<usize>{
    let list=rows(&st["tickets"]);
    let mut order=list.iter().enumerate().filter_map(|(i,t)|(t["status"]=="waiting").then_some(i)).collect::<Vec<_>>();
    order.sort_by_key(|&i|(std::cmp::Reverse(num(&list[i]["priority"])),num(&list[i]["createdAt"])));
    order
}
fn grant(t:&mut V,g:&V,now:u64,backfill:bool){
    if t["gpu"]!=g["key"]{t["asked"]=t["gpu"].clone()}
    if let Some(m)=t.as_object_mut(){
        for k in ["lanes","expectedStart","position"]{m.remove(k);}
    }
    t["status"]="granted".into();
    t["grantedAt"]=now.into();t["heartbeatAt"]=now.into();
    t["gpu"]=g["key"].clone();t["gpuIndex"]=g["index"].clone();
    t["device"]=json!({"host":g["host"],"server":g["server"].as_str().unwrap_or(text(&g["host"])),
        "name":g["name"],"index":g["index"],"node":g["node"]});
    if backfill{t["backfilled"]=true.into()}
}
pub(super) fn run(st:&mut V,cfg:&V,devices:&[V],now:u64)->Result<()>{
    for g in devices{capacity::heat(st,g,cfg)?}
    let mut lanes:HashMap<&str,(u64,Option<u64>)>=HashMap::new();
    for i in queue(st){
        let t=&st["tickets"][i];
        let mut pending=vec![];
        let mut position=u64::MAX;
        let mut expected=None;
        let mut chosen=None;
        for g in devices.iter().filter(|g|devices::targets(t,g)){
            let key=text(&g["key"]);
            let lane=lanes.get(key).copied();
            let fit=capacity::fits(t,g,st,cfg,now);
            if fit&&lane.is_none_or(|(_,at)|cfg["backfill"]!=false&&plan::end(t,now).zip(at).is_some_and(|(x,a)|x<=a)){
                chosen=Some((g,lane.is_some()));break
            }
            let (ahead,at)=lane.unwrap_or_else(||(0,plan::ready(st,g,now)));
            if ahead==0{expected=expected.into_iter().chain(at).min()}
            position=position.min(ahead+1);pending.push((key,ahead+1,at));
        }
        let t=&mut st["tickets"][i];
        if let Some((g,b))=chosen{grant(t,g,now,b);continue}
        let mut keys=vec![];
        for (k,n,e) in pending{keys.push(k);lanes.insert(k,(n,e));}
        t["lanes"]=json!(keys);
        t["expectedStart"]=json!(expected);
        t["position"]=json!((position<u64::MAX).then_some(position));
    }
    Ok(())
}
