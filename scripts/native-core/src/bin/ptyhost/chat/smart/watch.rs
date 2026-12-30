use super::*;
use tokio::time::{sleep,timeout,Duration};

// A quiet prompt only asks Hub to verify the transcript. It never sends input.
pub(in crate::chat) fn start(host:&Host,t:&Term){
    if !eligible(t){return}
    let h=host.clone();
    let (id,generation,seq)=(t.id.clone(),t.generation,t.prompt.input_seq);
    let mut signal=t.changed.subscribe();
    let mut delay=if t.meta["smartSubmission"]["attempts"].is_number(){10050}else{4300};
    tokio::spawn(async move{
        loop{
            if delay==0{
                if !matches!(timeout(Duration::from_secs(3600),signal.changed()).await,Ok(Ok(()))){return}
                delay=4300;
            }
            sleep(Duration::from_millis(delay)).await;
            let Ok(s)=h.state.lock()else{return};
            let Some(t)=s.terms.get(&id)else{return};
            if s.stopping||t.generation!=generation||t.exited.is_some()||t.prompt.input_seq!=seq||!eligible(t){return}
            signal.borrow_and_update();
            delay=4300u64.saturating_sub(now().saturating_sub(t.output_at));
            if delay>0||t.output_at<=t.write||!t.meta["sessionId"].is_string(){continue}
            let event=json!({"id":id,"generation":generation,"seq":seq,"end":t.buf.end,
                "expectedStartedAt":t.started,"expectedSessionId":t.meta["sessionId"],
                "at":t.write,"requestId":t.meta["smartSubmission"]["id"]});
            let _=crate::overview::turn::SIGNAL.send(format!("agy {event}"));
        }
    });
}
