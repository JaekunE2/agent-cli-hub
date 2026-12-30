use super::*;
use std::sync::atomic::{AtomicUsize,Ordering};
static ACTIVE:AtomicUsize=AtomicUsize::new(0);
struct Slot;
impl Drop for Slot{
    fn drop(&mut self){ACTIVE.fetch_sub(1,Ordering::AcqRel);}
}
pub(super) fn start(mut cmd:Command)->Result<Client>{
    ACTIVE.try_update(Ordering::AcqRel,Ordering::Acquire,|n|(n<4).then_some(n+1))
        .map_err(|_|"계정 요청이 많습니다. 잠시 뒤 다시 확인하세요.")?;
    let slot=Slot;
    let mut child=cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
        .spawn().map_err(|_|ERR)?;
    let input=child.stdin.take().ok_or(ERR)?;
    let output=child.stdout.take().ok_or(ERR)?;
    let (tx,rx)=mpsc::sync_channel(4);
    std::thread::Builder::new().name("codex-account".into()).spawn(move||{
        let _slot=slot;
        for line in BufReader::new(output.take(4*1024*1024)).lines(){
            let Ok(line)=line else{break};
            let Ok(v)=serde_json::from_str::<V>(&line)else{continue};
            if v["id"].is_u64()&&tx.send(v).is_err(){break}
        }
        drop(tx);
        // The request owns only stdin. EOF lets this independent child exit normally.
        let _=child.wait();
    }).map_err(|_|ERR)?;
    Ok(Client{tx:input,rx,seq:0,expires:Instant::now()+Duration::from_secs(30)})
}
