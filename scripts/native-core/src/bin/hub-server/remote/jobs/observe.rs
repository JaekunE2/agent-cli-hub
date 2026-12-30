use super::*;
use tokio::sync::Notify;
static WAKE:Notify=Notify::const_new();
pub(super) fn signal(){WAKE.notify_one()}
pub(crate) fn observe(h:Hub){
    let port=h.port;
    if !crate::instance::enabled(port,"CCD_GPU_GRANT")||STORE.set(crate::remote::gpu_queue(port)).is_err(){return}
    tokio::spawn(async move{
        while !h.stopping.load(std::sync::atomic::Ordering::SeqCst){
            let guard=HOSTS.read().await;
            let active=tokio::task::spawn_blocking(move||{
                let state=load(&File::open(STORE.get().ok_or(IO)?.as_str())?)?;
                let active=rows(&state["tickets"]).iter().any(|t|matches!(text(&t["status"]),"waiting"|"granted"));
                if active{run::handle(port,"tick",V::Null)?;execute::resume(&state)}
                Ok::<_,Error>(active)
            }).await.ok().and_then(|r|r.ok()).unwrap_or(false);
            drop(guard);
            let wait=std::time::Duration::from_secs(if active{5}else{120});
            let _=tokio::time::timeout(wait,WAKE.notified()).await;
        }
    });
}
