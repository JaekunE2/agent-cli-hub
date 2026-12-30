use super::*;
use std::sync::atomic::{AtomicU64,Ordering};
static NEXT:AtomicU64=AtomicU64::new(0);
const QUIET:u64=120_000;

// Piggyback on overview reads. No timer, PTY mutation or foreground lock waits.
pub(crate) fn trim(h:&Host){
    let now=crate::state::now();
    let next=NEXT.load(Ordering::Relaxed);
    if now<next||NEXT.compare_exchange(next,now+30_000,Ordering::Relaxed,Ordering::Relaxed).is_err(){return}
    let work={
        let Ok(s)=h.state.try_lock()else{return};
        s.terms.values().filter(|t|{
            let m=&t.meta;
            let last=t.started.max(t.output_at).max(t.write).max(m["lastResizeAt"].as_u64().unwrap_or(0));
            if now.saturating_sub(last)<QUIET||t.viewers.receiver_count()>0{return false}
            t.exited.is_some()||t.probe.is_none()&&!t.prompt.pending()&&m["status"]!="busy"&&
                m["turnActive"]!=true&&m["dispatchPending"]!=true&&
                m["queuedChat"].as_array().is_none_or(Vec::is_empty)
        }).map(|t|(t.screen.clone(),t.buf.end)).collect::<Vec<_>>()
    };
    for (cache,end) in work{
        let Ok(mut c)=cache.try_lock()else{continue};
        release(&mut c,end,now);
    }
}
fn release(c:&mut Cache,end:u64,now:u64){
    if c.parser.is_none()||now.saturating_sub(c.touched)<QUIET{return}
    if end<=1_000_000{
        *c=Cache::default()
    }else{
        // The raw ring wrapped. Preserve VT state and drop only duplicate decoded lines.
        c.lines=Vec::new();
        c.history=0;
        c.size=(0,0);
    }
}
#[test]
fn idle_screen_preserves_wrapped_history(){
    let mut c=Cache{parser:Some(vt100::Parser::new(3u16.try_into().unwrap(),40u16.try_into().unwrap(),1000)),
        lines:vec!["recent".to_owned()],size:(40,3),history:8,touched:100,..Default::default()};
    release(&mut c,87,QUIET+99);
    assert_eq!(c.lines,["recent"]);
    release(&mut c,1_000_001,QUIET+100);
    assert!(c.parser.is_some()&&c.lines.is_empty());
    assert_eq!(c.size,(0,0));
    release(&mut c,1_000_000,QUIET+100);
    assert!(c.parser.is_none());
}
