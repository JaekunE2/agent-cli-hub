use super::*;
use std::{sync::{Mutex,Arc},collections::VecDeque,time::Duration};
struct Record{path:PathBuf,prior:Vec<u8>,result:V}
static PENDING:Mutex<VecDeque<Arc<Record>>>=Mutex::new(VecDeque::new());

fn save(item:&Record)->bool{
    let Ok(mut doc)=serde_json::from_slice::<V>(&item.prior)else{return false};
    doc["result"]=item.result.clone();
    files::edit(&item.path,doc.to_string().as_bytes(),&item.prior).is_ok()
}
fn retry(item:Arc<Record>){
    if save(&item)||files::read(&item.path,8192).is_ok_and(|b|b.as_deref()!=Some(item.prior.as_slice())){
        if let Ok(mut pending)=PENDING.lock(){pending.retain(|e|!Arc::ptr_eq(e,&item))}
    }
}
pub(super) fn lookup(path:&PathBuf,prior:&[u8])->Option<V>{
    let item=PENDING.lock().ok()?.iter().find(|r|r.path==*path&&r.prior==prior)?.clone();
    let result=item.result.clone();
    retry(item);
    Some(result)
}
pub(super) fn finish(ticket:Ticket,result:V){
    let item=Arc::new(Record{path:ticket.path,prior:ticket.prior,result});
    if save(&item){return}
    let Ok(mut pending)=PENDING.lock()else{return};
    pending.retain(|r|r.path!=item.path);
    pending.push_front(item.clone());
    pending.truncate(128);
    drop(pending);
    if let Ok(rt)=tokio::runtime::Handle::try_current(){
        rt.spawn(async move{
            tokio::time::sleep(Duration::from_secs(1)).await;
            let _=tokio::task::spawn_blocking(move||retry(item)).await;
        });
    }
}
