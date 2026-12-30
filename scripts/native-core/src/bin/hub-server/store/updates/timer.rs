use super::*;
use std::time::Duration;

pub fn start(port:u16,mut stop:tokio::sync::watch::Receiver<bool>){
    if !crate::instance::enabled(port,"CCD_WATCHDOG"){return}
    tokio::spawn(async move{
        let mut delay=Duration::from_secs(60);
        loop{
            tokio::select!{
                _=stop.changed()=>break,
                _=tokio::time::sleep(delay)=>{}
            }
            if *stop.borrow(){break}
            delay=Duration::from_secs(6*3600);
            let Ok(store)=disk::load().await else{continue};
            let remote=state::installed(&store).any(|a|!text(&a["storeSource"]["key"]).starts_with("local:"));
            drop(store);
            if remote{
                tokio::select!{
                    _=stop.changed()=>break,
                    _=shared()=>{}
                }
            }
        }
    });
}
