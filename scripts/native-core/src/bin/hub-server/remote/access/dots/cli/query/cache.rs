use super::*;
use std::sync::{LazyLock,atomic::{AtomicU64,Ordering}};
static CACHE:LazyLock<Mutex<HashMap<String,(Instant,V)>>>=LazyLock::new(Default::default);
static LOCKS:LazyLock<[Mutex<()>;16]>=LazyLock::new(Default::default);
static GENERATION:AtomicU64=AtomicU64::new(0);
pub(super) fn clear(){
    GENERATION.fetch_add(1,Ordering::SeqCst);
    if let Ok(mut c)=CACHE.lock(){c.clear()}
}
pub(super) fn run(key:String,k:String,op:&str,fresh:bool,f:impl FnOnce()->Result<V>)->Result<V>{
    let seq=GENERATION.load(Ordering::SeqCst);
    let start=Instant::now();
    let slot=key.as_bytes()[0]as usize%16;
    let _g=LOCKS[slot].lock().map_err(|_|IO)?;
    let ttl=Duration::from_secs(match op{"list"=>300,"insights"=>60,_=>8});
    if let Some((at,v))=CACHE.lock().map_err(|_|IO)?.get(&k){
        if at.elapsed()<ttl&&(!fresh||*at>=start){return Ok(v.clone())}
    }
    let v=f()?;
    let mut c=CACHE.lock().map_err(|_|IO)?;
    if GENERATION.load(Ordering::SeqCst)==seq&&v.to_string().len()<=256*1024{
        c.retain(|_,(at,_)|at.elapsed()<Duration::from_secs(300));
        if c.len()>=32{c.clear()}
        c.insert(k,(Instant::now(),v.clone()));
    }
    Ok(v)
}
