use super::*;
use std::sync::atomic::{AtomicBool,Ordering};
static ENABLED:AtomicBool=AtomicBool::new(false);
static TRACKING:AtomicBool=AtomicBool::new(false);
pub(super) fn tracking()->bool{TRACKING.load(Ordering::Acquire)}
static COUNTS:Mutex<[usize;4]>=Mutex::new([0;4]);
pub(super) fn init(h:&Hub){
    if h.port!=7777||!servers::config().is_ok_and(|v|v["pickle"]!=false){return}
    ENABLED.store(true,Ordering::Release);
    if !settings::enabled(){return}
    tokio::task::spawn_blocking(move||{
        let Ok(_lock)=WRITE.lock()else{return};
        if let Ok(db)=tasks::get(){count(&db)}
        for (i,name) in ["sessions.json","handoffs.json"].iter().enumerate(){
            if let Ok(v)=data(name){requests(i,&v)}
        }
    });
}
pub(crate) fn pickle_enabled()->bool{ENABLED.load(Ordering::Acquire)}
pub(crate) fn pickle_status()->V{
    let [waiting,doing,sessions,handoffs]=*COUNTS.lock().unwrap();
    json!({"waiting":waiting,"doing":doing,"asks":sessions+handoffs})
}
pub(super) fn count(db:&V){
    let mut tally=COUNTS.lock().unwrap();
    tally[0]=rows(&db["items"]).iter().filter(|t|t["status"]=="open").count();
    tally[1]=rows(&db["items"]).iter().filter(|t|t["status"]=="doing").count();
}
pub(super) fn requests(index:usize,v:&V){
    if index==1{TRACKING.store(rows(&v["items"]).iter().any(|r|r["status"]=="running"),Ordering::Release)}
    let (k,s)=if index==0{("reqs","pending")}else{("items","approval")};
    COUNTS.lock().unwrap()[2+index]=rows(&v[k]).iter().filter(|r|r["status"]==s).count()
}
