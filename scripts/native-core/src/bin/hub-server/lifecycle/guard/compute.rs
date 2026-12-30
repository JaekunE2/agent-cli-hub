use super::*;
use std::{sync::{Condvar,Mutex},time::{Duration,Instant}};
mod report;
use report::{Report,query};
struct Sample{at:Option<Instant>,pids:Option<Report>,loading:bool}
static JOB:Mutex<Sample>=Mutex::new(Sample{at:None,pids:None,loading:false});
static DONE:Condvar=Condvar::new();

fn sample<T>(ms:u64,ttl:u64,read:impl FnOnce(&Report)->T)->Option<T>{
    let mut state=JOB.lock().ok()?;
    if !state.loading&&!state.at.is_some_and(|t|t.elapsed()<Duration::from_secs(ttl)){
        std::thread::Builder::new().name("idle-gpu".into()).spawn(||{
            let pids=query();
            if let Ok(mut state)=JOB.lock(){
                *state=Sample{pids,at:Some(Instant::now()),loading:false};
                DONE.notify_all()
            }
        }).ok()?;
        state.loading=true;
    }
    let (s,_)=DONE.wait_timeout_while(state,Duration::from_millis(ms),|v|v.loading).ok()?;
    if s.loading{return None}
    Some(read(s.pids.as_ref()?))
}

#[cfg(windows)]
pub(crate) fn gpu_usage()->Option<HashMap<u32,Option<u64>>>{
    sample(180,5,|r|r.present.then(||r.pids.clone())).flatten()
}
pub(super) fn guard(t:&V,gpu:&V)->Result<()>{
    let pid=t["pid"].as_u64().and_then(|n|u32::try_from(n).ok()).filter(|p|*p>0).ok_or_else(offline)?;
    let owned=sessions::metrics::owned_pids(pid).ok_or_else(offline)?;
    if !gpu.is_null()&&owned.iter().filter(|p|**p!=pid).any(|p|tasks::gpu(gpu,&json!({"id":t["id"],"pid":p}))){
        return Err(skip("하위 프로세스가 GPU를 사용하거나 대기하고 있습니다."))
    }
    match sample(1500,1,|r|r.pids.keys().any(|p|owned.contains(p))){
        Some(false)=>Ok(()),
        Some(true)=>Err(skip("로컬 GPU를 사용 중입니다.")),
        None=>Err(skip("GPU 사용 여부를 확인할 수 없어 터미널을 유지했습니다.")),
    }
}

