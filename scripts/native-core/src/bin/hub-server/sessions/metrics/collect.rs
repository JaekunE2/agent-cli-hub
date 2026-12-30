use super::*;
mod rollup;
mod programs;
mod network;
pub(super) fn run(terms:Vec<V>,prior:Sample,host:u32)->Option<Sample>{
    let cores=std::thread::available_parallelism().map_or(1,usize::from);
    let (total,used)=windows::memory()?;
    let (_,groups)=group::read().ok()?;
    let assignments=&groups["assignments"];
    let mut map=HashMap::<&str,Vec<u32>>::from([("__other__",vec![])]);
    for g in list(&groups["groups"]){if g["hidden"]!=true{map.insert(text(&g["id"]),vec![]);}}
    for t in terms.iter().filter(|t|t["operator"]!=true&&t["exited"].is_null()){
        let Some(pid)=t["pid"].as_u64().filter(|v|*v>0&&*v<=u32::MAX as u64)else{continue};
        let id=text(&assignments[format!("term:{}",text(&t["id"]))]);
        let group=if id.is_empty(){text(&assignments[format!("sid:{}",text(&t["sessionId"]))])}else{id};
        let key=if map.contains_key(group){group}else{"__other__"};
        map.get_mut(key)?.push(pid as u32);
    }
    let mut names=HashMap::new();
    let children=windows::graph(Some(&mut names))?;
    programs::assign(&groups,&mut map,&children,&names,host);
    let active=map.values().any(|p|!p.is_empty());
    let gpu=if active{crate::lifecycle::gpu_usage()}else{None};
    let net=if active{network::read()}else{None};
    let at=Instant::now();
    let mut by=json!({});
    let core=[host,std::process::id()].into_iter().filter_map(windows::sample).map(|v|v.ram).sum::<u64>();
    let mut scoped=rollup::Scope::new(&map,&children,&prior,at,cores);
    let mut ram=0;
    for (key,pids) in map{
        let row=scoped.group(&pids,gpu.as_ref(),net.as_ref(),&names);
        ram+=row["ramBytes"].as_u64()?;
        by[key]=row;
    }
    let ts=now();
    let claimed:HashSet<u32>=scoped.next.keys().copied().collect();
    let orphan_candidates=orphan::candidates(&children,&names,&claimed,ts);
    let orphan_drivers=if orphan_candidates.is_empty(){
        Vec::new()
    }else{
        let net_owned;
        let net_ref=match net.as_ref(){
            Some(n)=>Some(n),
            None=>{net_owned=network::read();net_owned.as_ref()}
        };
        if let Some(n)=net_ref{
            let conns:HashSet<u32>=n.counts.keys().copied().collect();
            orphan::inspect(orphan_candidates,&children,&names,&claimed,&conns,ts)
        }else{
            Vec::new()
        }
    };
    let orphan_procs=orphan_drivers.len();
    let orphan_ram:u64=orphan_drivers.iter().filter_map(|d|d["bytes"].as_u64()).sum();
    let summary=json!({"totalRamBytes":total,"usedRamBytes":used,"groupsRamBytes":ram,"hubCoreRamBytes":core,
        "externalRamBytes":used.saturating_sub(ram+core),
        "orphanDrivers":orphan_drivers,
        "orphanPlaywrightProcs":orphan_procs,
        "orphanPlaywrightRamBytes":orphan_ram});
    let body=json!({"ok":true,"at":ts,"cores":cores,"totalRamBytes":total,"byGroup":by,"summary":summary,
        "canRemoveDriver":false,"samples":{"cpu":prior.at.is_some(),"io":prior.at.is_some(),"gpu":gpu.is_some(),"network":net.is_some()}});
    Some(Sample{at:Some(at),readings:scoped.next,body})
}
