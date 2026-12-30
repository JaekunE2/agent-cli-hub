use super::*;
fn assigned(key:&str,id:&str,s:&V)->bool{
    match key{
        "any"=>id=="local",
        "auto"=>id=="local"||s["auto"]==true,
        "plan"=>true,
        _=>key.split_once(':').is_some_and(|(h,_)|h==id)
    }
}
pub(super) fn sample(cfg:&V,state:&V,request:Option<&V>,plan:bool)->Result<Vec<V>>{
    let mut desired=rows(&state["tickets"]).iter().filter(|t|t["status"]=="waiting")
        .map(|t|text(&t["gpu"])).collect::<Vec<_>>();
    if let Some(t)=request{desired.push(text(&t["gpu"]))}
    if plan{desired.push("plan")}
    let mut list=Vec::new();
    let want=|id:&str,s:&V|desired.iter().any(|key|assigned(key,id,s));
    if want("local",&V::Null){
        let local=crate::dashboard::home::gpu_devices();
        list.extend(rows(&local).iter().cloned());
    }
    for s in servers::all(cfg)?{
        let id=text(&s["id"]);
        if !want(id,&s)||!state["resources"][id]["enabled"].as_bool().unwrap_or(s["enabled"]!=false)||
            registry::validate::server(&s).is_err(){continue}
        // Use cached telemetry for previews. Only explicit tickets can initiate SSH here.
        let data=if desired.iter().any(|k|*k!="plan"&&assigned(k,id,&s)){
            probe::sample(id,5).unwrap_or_default()
        }else{probe::latest(&s)};
        if data["ok"]!=true||now().saturating_sub(num(&data["probedAt"]))>20_000{continue}
        for g in rows(&data["gpus"]){
            let mut gpu=g.clone();
            gpu["remoteRam"]=data["ram"].clone();
            gpu["passwordOnly"]=(!ssh::key_only(&s)).into();
            gpu["server"]=s["name"].as_str().unwrap_or(id).into();
            for k in ["reserveBaseMB","idleMB","idleOnly","auto","speed","note"]{
                gpu[k]=s[k].clone()
            }
            gpu["envs"]=json!(s["envs"].as_object().map(|e|e.keys().collect::<Vec<_>>()).unwrap_or_default());
            list.push(gpu)
        }
    }
    Ok(list)
}
pub(super) fn targets(t:&V,g:&V)->bool{
    match text(&t["gpu"]){
        "auto"=>g["host"]=="local"||g["auto"]==true&&(g["passwordOnly"]!=true||t["passwordSsh"]==true),
        "any"=>g["host"]=="local",
        k=>k.strip_suffix(":*").map_or_else(||k==g["key"],|h|h==g["host"])
    }
}
