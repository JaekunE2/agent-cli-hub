use super::{Hub,publish};
use tokio::time::{sleep,timeout,Duration};
use tokio_tungstenite::tungstenite::Message;
use futures_util::StreamExt;
use serde_json::json;

async fn follow(h:&Hub)->Option<()>{
    let addr=format!("ws://127.0.0.1:{}/overview-events?turns=1",h.host.port);
    let mut socket=crate::viewer::channel(h,&addr).await.ok()?;
    let first=timeout(Duration::from_secs(3),socket.next()).await.ok()??.ok()?;
    if !matches!(first,Message::Text(pid) if pid.as_str()==h.host.pid.to_string()){return None}
    publish(&h.bus,"overview",&json!({}));
    while let Some(Ok(frame))=socket.next().await{
        match frame{
            Message::Text(s) if s.as_str()=="overview"=>publish(&h.bus,"overview",&json!({})),
            Message::Text(s) if s.starts_with("agy ")=>crate::history::smart::agy::observe(h,&s[4..]),
            Message::Text(s) if s.starts_with("turn ")=>crate::git_review::submitted(h,&s[5..]),
            Message::Text(s) if s.starts_with("bind ")=>crate::history::bind::observe(h,&s[5..]),
            Message::Ping(_)|Message::Pong(_)=>{}
            _=>break,
        }
    }
    None
}

pub fn watch(h:Hub){
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        loop{
            tokio::select!{
                _=stop.changed()=>return,
                _=follow(&h)=>{}
            }
            // Older PTY hosts may be preserved across a Hub upgrade.
            publish(&h.bus,"overview",&json!({}));
            tokio::select!{
                _=stop.changed()=>return,
                _=sleep(Duration::from_secs(5))=>{}
            }
        }
    });
}
