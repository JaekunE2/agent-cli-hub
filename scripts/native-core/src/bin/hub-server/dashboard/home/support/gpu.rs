use super::*;
mod probe;
mod queue;
pub(crate) use queue::ticket;
mod system;
pub(crate) fn devices()->V{probe::fresh()}
pub(super) fn get(port:u16,relay:bool)->Result<V>{
    let file=crate::remote::gpu_queue(port);
    let state=sessions::disk::File::open(file).and_then(|f|f.read()).map_err(|e|e.0)?.unwrap_or_default();
    let config=policy::load("config.json").ok_or(IO)?;
    let cfg=&config["gpu"];
    let opt=|key:&str,n|cfg[key].as_u64().unwrap_or(n);
    let (active,waiting,history)=queue::snapshot(&state,relay);
    let devices=probe::devices();
    let mut gpus=rows(&devices).to_vec();
    let servers=system::servers(&state,cfg,relay)?;
    for s in &servers{
        if s["enabled"]==true&&s["reachable"]==true{
            gpus.extend_from_slice(rows(&s["probe"]["gpus"]));
        }
    }
    let mut lanes=json!({});
    for gpu in &mut gpus{
        let key=text(&gpu["key"]).to_owned();
        let enabled=state["resources"][&key]["enabled"]!=false;
        let jobs:Vec<_>=active.iter().filter(|t|t["gpu"]==key).collect();
        let count=jobs.iter().fold(0u64,|n,t|n.saturating_add(t["memMB"].as_u64().unwrap_or(0)));
        gpu["enabled"]=enabled.into();
        gpu["deviceEnabled"]=enabled.into();
        gpu["leasedMB"]=count.into();
        gpu["exclusive"]=jobs.iter().any(|t|t["exclusive"]==true).into();
        let ids:Vec<_>=waiting.iter().filter(|t|t["gpu"]==key||rows(&t["lanes"]).iter().any(|v|*v==key)).map(|t|&t["id"]).collect();
        lanes[&key]=json!({"waiting":ids,"head":ids.first(),"running":jobs.len()});
    }
    Ok(json!({"readOnly":relay||!crate::instance::enabled(port,"CCD_GPU_GRANT"),"nativeRemote":!relay,"gpus":gpus,"clockOffset":crate::local_time::offset(),"lanes":lanes,
        "servers":servers,"ram":system::ram(&active,opt("ramMarginMB",4096)),
        "active":active,"waiting":waiting,"history":history,"heatLog":[],"ramUse":{},
        "heatLimits":{"hotC":opt("hotC",85),"hotTlimitC":opt("hotTlimitC",8),
            "hotCpuC":opt("hotCpuC",92),"hysteresisC":opt("heatHysteresisC",7)},
        "config":{"marginMB":opt("marginMB",1024),"idleMB":opt("idleMB",3500)},
        "error":devices.is_null().then_some("로컬 GPU 사용량을 확인할 수 없습니다.")}))
}
