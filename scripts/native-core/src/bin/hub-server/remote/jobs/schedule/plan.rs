use super::*;
pub(super) fn end(t:&V,start:u64)->Option<u64>{
    let m=t["estMin"].as_u64()?.checked_mul(60000)?;
    (m>0).then(||start.saturating_add(m))
}
pub(super) fn ready(state:&V,g:&V,now:u64)->Option<u64>{
    let mut at=None;
    for t in rows(&state["tickets"]).iter().filter(|t|t["status"]=="granted"&&t["gpu"]==g["key"]){
        let stop=end(t,t["grantedAt"].as_u64()?)?.max(now.saturating_add(300000));
        at=Some(at.unwrap_or(0).max(stop))
    }
    at
}
pub(crate) fn preview(st:&V,cfg:&V,devices:&[V],q:&V,now:u64)->Result<V>{
    let t=request::spec(q)?;
    let mut list=Vec::new();
    for g in devices{
        let key=text(&g["key"]);
        if st["resources"][key]["enabled"]==false{continue}
        let ahead=rows(&st["tickets"]).iter().filter(|x|x["status"]=="waiting"&&devices::targets(x,g)).collect::<Vec<_>>();
        let initial=if capacity::fits(&t,g,st,cfg,now){Some(now)}else{ready(st,g,now)};
        let mut start=ahead.iter().fold(initial,|s,a|s.and_then(|ms|end(a,ms)));
        let why=if num(&t["memMB"])>num(&g["totalMB"]).saturating_sub(capacity::base(g,cfg)).saturating_sub(opt(cfg,"marginMB",1024)){
            "메모리 부족"
        }else if st["heat"][key]==true{"과열로 새 작업 보류 중"}else if start.is_none(){"시작 시각 미정"}else{""};
        if !why.is_empty(){start=None}
        let speed=g["speed"].as_f64().filter(|v|*v>0.0).unwrap_or(1.0);
        let finish=start.and_then(|s|end(&t,s).map(|n|s.saturating_add(((n-s) as f64/speed).round()as u64)));
        list.push(json!({"key":key,"name":g["name"],"server":g["server"].as_str().unwrap_or("이 PC"),"totalMB":g["totalMB"],
            "speed":speed,"ahead":ahead.len(),"start":start,"end":finish,"why":why,"envs":rows(&g["envs"]),
            "note":text(&g["note"]),"how":format!("--gpu {key}")}))
    }
    list.sort_by_key(|v|v["end"].as_u64().or(v["start"].as_u64()).unwrap_or(u64::MAX));
    Ok(json!({"ok":true,"now":now,"gpus":list}))
}
