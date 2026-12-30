use super::*;
use tokio::{task::spawn_blocking,time::{sleep,Duration}};

// Watch only terminals with pending input. No browser, session scan or periodic poll.
pub(super) fn start(host:Host,t:&Term){
    let (id,generation,started)=(t.id.clone(),t.generation,t.started);
    let mut signal=t.changed.subscribe();
    let first=queue::items(t)[0]["id"].clone();
    tokio::spawn(async move{
        let mut delay=100;
        let mut capacity=0u64;
        loop{
            if delay==0{
                if signal.changed().await.is_err(){return}
                delay=400;
            }
            sleep(Duration::from_millis(delay)).await;
            let changed=signal.has_changed().unwrap_or(false);
            signal.borrow_and_update();
            let h=host.clone();
            let key=id.clone();
            let watch=first.clone();
            let backoff=if changed||capacity==0{1100}else{(capacity*2).min(5000)};
            let next=spawn_blocking(move||{
                {
                    let s=h.state.lock().ok()?;
                    let term=s.terms.get(&key)?;
                    if s.stopping||term.generation!=generation||term.exited.is_some()||
                        term.meta["nativeChatWatch"]!=watch||queue::items(term).is_empty(){return None}
                    if term.meta["status"]=="busy"||term.meta["needsInput"]==true{return Some(0)}
                }
                let result=h.chat(json!({"op":"drain","request":{"id":key,"expectedStartedAt":started}}));
                let s=h.state.lock().ok()?;
                let term=s.terms.get(&key)?;
                if queue::items(term).is_empty(){return None}
                let quiet=now().saturating_sub(term.output_at);
                let recent=now().saturating_sub(term.write);
                Some(if result.1["code"]=="PROJECT_CAPACITY"{backoff}
                    else if result.1["code"]=="INPUT_FAILED"{1100}
                    else if term.output_at>term.write&&quiet<350{360-quiet}
                    else if term.output_at>term.write&&recent<1000{1010-recent}
                    else if changed&&result.1["code"]=="TERMINAL_CHANGED"{400}
                    else{0})
            }).await;
            let Ok(Some(again))=next else{return};
            capacity=if again==backoff{again}else{0};
            delay=again;
        }
    });
}
