use super::*;
use std::sync::{LazyLock,Mutex};
use std::collections::VecDeque;

struct Spawn{start:u64,end:Option<u64>,running:bool,done:bool}
type Record=(String,&'static str,Vec<Spawn>);
static CACHE:LazyLock<Mutex<VecDeque<Record>>>=LazyLock::new(Default::default);

fn spawn(r:&V)->Option<Spawn>{
    if r["daemon"]==true||!["Agent","Task","spawn_agent","invoke_subagent","swarm"].iter()
        .any(|s|s.eq_ignore_ascii_case(text(&r["tool"]))){return None}
    Some(Spawn{start:r["startedAt"].as_u64()?,end:r["finishedAt"].as_u64(),running:r["status"]=="running",done:r["status"]=="done"})
}
// Store timings only, never a tool's prompt, output or remote path.
pub(in crate::history) fn remember(src:&Source,data:Option<&Activity>){
    let list=data.into_iter().flat_map(|a|a.tasks.iter()).rev().filter_map(spawn).take(250).collect::<Vec<_>>();
    let Ok(mut cache)=CACHE.try_lock()else{return};
    cache.retain(|r|r.0!=src.id);
    if !list.is_empty(){cache.push_front((src.id.clone(),src.agent,list));cache.truncate(64);}
}
pub(crate) fn read(id:&str,agent:&str,since:u64)->Option<V>{
    let cache=CACHE.try_lock().ok()?;
    let item=cache.iter().find(|r|r.0==id&&r.1==agent)?;
    summary(&item.2,since,crate::usage::millis() as u64)
}
fn summary(list:&[Spawn],since:u64,now:u64)->Option<V>{
    let (mut observed,mut active,mut done)=(0,0,0);
    let mut events=Vec::new();
    for r in list.iter().filter(|r|r.start>=since&&r.start<=now){
        observed+=1;
        if r.running{active+=1}
        if r.done{done+=1}
        let end=r.end.unwrap_or(if r.running{now}else{0});
        if end>r.start{events.extend([(r.start,1),(end,-1)])}
    }
    if observed==0{return None}
    events.sort_unstable();
    let (mut peak,mut running)=(active,0);
    for (_,n) in events{running+=n;peak=peak.max(running)}
    Some(json!({"observed":observed,"active":active,"done":done,"peak":peak}))
}
#[cfg(test)] mod tests;
