use super::*;
use tokio::sync::{Notify,oneshot};
// Coalesce events and release the worker thread completely between bursts.
// Queue-owned jobs may outlive a Hub restart, so do not block runtime shutdown.
pub(super) fn start(h:&Hub,signal:&'static Notify,seconds:u64,process:fn(&Hub)->Result<bool>){
    if h.port!=7777||!pickle_enabled(){return}
    let h=h.clone();
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        let mut retry=settings::enabled();
        if retry{signal.notify_one()}
        while !*stop.borrow(){
            tokio::select!{
                _=stop.changed()=>break,
                _=signal.notified()=>{},
                _=tokio::time::sleep(Duration::from_secs(seconds)),if retry=>{}
            }
            let hub=h.clone();
            let rt=tokio::runtime::Handle::current();
            let(tx,rx)=oneshot::channel();
            let task=std::thread::Builder::new().name("pickle".into()).spawn(move||{
                let _scope=rt.enter();
                let _=tx.send(process(&hub).unwrap_or(false));
            });
            if task.is_err(){retry=true;continue}
            tokio::select!{
                _=stop.changed()=>break,
                done=rx=>retry=done.unwrap_or(false)
            }
        }
    });
}
