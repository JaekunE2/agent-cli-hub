use super::*;
use std::{env,sync::atomic::AtomicI64};
static READY:AtomicI64=AtomicI64::new(0);
static DETACHED:AtomicI64=AtomicI64::new(0);
static REATTACHED:AtomicI64=AtomicI64::new(0);
pub(super) fn lost(){
    let _=DETACHED.compare_exchange(0,crate::usage::millis(),SeqCst,SeqCst);
}
pub(super) fn observe(h:&Hub,terms:&Value)->Value{
    let now=crate::usage::millis();
    let ready=READY.compare_exchange(0,now,SeqCst,SeqCst).unwrap_or_else(|t|t);
    let ready=if ready==0{now}else{ready};
    if DETACHED.swap(0,SeqCst)>0{REATTACHED.store(now,SeqCst)}
    let count=terms.as_array().map_or(0,|v|v.iter().filter(|t|t["exited"].is_null()).count());
    let mut v=json!({"runtime":"Rust","ptyRuntime":"Rust","build":crate::web::revision(),
        "apiAt":ready,"ptyAt":h.boot_ms,"readyAt":ready,"ptyPid":h.host.pid,"terminalCount":count});
    let attached=REATTACHED.load(SeqCst);
    if attached>0{v["reattachedAt"]=attached.into()}
    if env::var("CCD_DESKTOP_LAUNCHER").as_deref()==Ok("1")&&
        env::var("CCD_PTY_PID").ok().and_then(|s|s.parse::<u32>().ok())==Some(h.host.pid){
        if let Ok(raw)=env::var("CCD_RECOVERY_FROM"){prior(&mut v,&raw,h.boot_ms)}
    }
    v
}
fn prior(v:&mut Value,raw:&str,boot:i64){
    let mut parts=raw.split(',');
    let Some(pid)=parts.next().and_then(|v|v.parse::<u32>().ok())else{return};
    let Some(lost)=parts.next().and_then(|v|v.parse::<i64>().ok())else{return};
    let Some(code)=parts.next().and_then(|v|v.parse::<i32>().ok())else{return};
    if parts.next().is_some()||pid==0||pid==id()||code==0||lost<=0||lost>boot||boot-lost>600000{return}
    v["priorPid"]=pid.into();
    v["lostAt"]=lost.into();
    v["exitCode"]=format!("0x{:08X}",code as u32).into();
}
