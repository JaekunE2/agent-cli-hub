use super::{Hub,viewing,feeds::Feeds};
use tokio::time::{sleep,Duration};

pub(super) fn start(h:Hub){
    let hub=h.clone();
    let mut done=hub.stop.subscribe();
    tokio::spawn(async move{
        let mut feeds=Feeds::default();
        let mut slow=false;
        #[cfg(windows)]let mut ui=crate::web::watch::Watch::default();
        loop{
            tokio::select!{
                _=done.changed()=>return,
                _=sleep(Duration::from_secs(4))=>{}
            }
            if !viewing(){feeds=Feeds::default();continue}
            let h=hub.clone();
            #[cfg(windows)]ui.tick(&h).await;
            slow=!slow;
            feeds=tokio::task::spawn_blocking(move||{feeds.tick(&h,slow);feeds}).await.unwrap_or_default();
        }
    });
    let mut end=h.stop.subscribe();
    let bus=h.bus.clone();
    tokio::spawn(async move{
        loop{
            tokio::select!{
                _=end.changed()=>return,
                _=sleep(Duration::from_secs(8))=>{}
            }
            if !viewing(){continue}
            let events=bus.clone();
            let _=tokio::task::spawn_blocking(move||crate::git_review::monitor::sample(&events)).await;
        }
    });
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        loop{
            tokio::select!{
                _=stop.changed()=>return,
                _=sleep(Duration::from_millis(550))=>{}
            }
            if !viewing()||!crate::history::changes::pending(){continue}
            let bus=h.bus.clone();
            let _=tokio::task::spawn_blocking(move||crate::history::changes::sample(&bus)).await;
        }
    });
}
