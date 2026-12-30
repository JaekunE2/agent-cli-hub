use super::*;
use std::{sync::{Mutex,Condvar},time::{Duration,Instant}};
mod query;
struct Sample{value:V,at:Option<Instant>,running:bool}
static CACHE:Mutex<Sample>=Mutex::new(Sample{value:V::Null,at:None,running:false});
static READY:Condvar=Condvar::new();
// Measurements used for new grants must not reuse stale dashboard readings.
pub(super) fn fresh()->V{
    let _=devices();
    let Ok(cache)=CACHE.lock()else{return V::Null};
    let Ok((s,_))=READY.wait_timeout_while(cache,Duration::from_millis(2500),|s|s.running)else{return V::Null};
    if s.at.is_some_and(|t|t.elapsed()<Duration::from_secs(10)){s.value.clone()}else{V::Null}
}
pub(super) fn devices()->V{
    let Ok(mut cache)=CACHE.lock() else{return V::Null};
    if cache.at.is_some_and(|t|t.elapsed()<Duration::from_secs(5)){return cache.value.clone()}
    if !cache.running{
        cache.running=true;
        if std::thread::Builder::new().name("gpu-probe".into()).spawn(||{
            let result=query::read().unwrap_or_default();
            if let Ok(mut s)=CACHE.lock(){
                *s=Sample{value:result,at:Some(Instant::now()),running:false};
                READY.notify_all()
            }
        }).is_err(){cache.running=false;}
    }
    if cache.at.is_some(){return cache.value.clone()}
    READY.wait_timeout_while(cache,Duration::from_millis(1500),|s|s.running)
        .map(|(s,_)|s.value.clone()).unwrap_or_default()
}
