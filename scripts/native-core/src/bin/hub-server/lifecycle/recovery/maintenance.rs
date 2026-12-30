use super::*;
use tokio::time::{sleep,Duration};
fn time(t:&V)->u64{
    ["turnEndedAt","lastOutputAt","lastInputAt","startedAt"].iter().filter_map(|k|t[*k].as_u64()).max().unwrap_or_default()
}
fn candidates(mut terms:Vec<V>,now:u64)->Vec<V>{
    terms.retain(|t|t["exited"].is_u64()&&t["queuedChatCount"]==0&&t["hibernation"]!=true&&
        t["operator"]!=true&&t["needsInput"]!=true&&t["projectTask"].is_null()&&t["research"]!=true&&
        crate::schedule::input::uuid(text(&t["sessionId"])));
    terms.sort_by_key(|t|std::cmp::Reverse(time(t)));
    terms.into_iter().enumerate().filter(|(i,t)|*i>=15||now.saturating_sub(time(t))>48*3600_000)
        .map(|(_,t)|t).take(16).collect()
}
async fn prune(h:&Hub){
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{return};
    for row in candidates(terms,crate::usage::millis() as u64){
        // Never discard the only copy of a transcript or a viewer's current buffer.
        let t=row.clone();
        let saved=spawn_blocking(move||guard::saved(&t).is_some()).await.unwrap_or(false);
        if saved{
            let body=json!({"cleanup":"exited","id":row["id"],"startedAt":row["startedAt"],"expectedSessionId":row["sessionId"]});
            let _=action::run(h.clone(),"cleanup",body,None).await;
        }
    }
}
pub(super) fn start(h:Hub){
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        let mut interval=15;
        loop{
            tokio::select!{
                _=stop.changed()=>return,
                _=sleep(Duration::from_secs(interval))=>prune(&h).await,
            }
            interval=600;
        }
    });
}
