use super::*;
use player::Player;
use std::{collections::HashMap,time::{Duration,Instant},sync::{Arc,LazyLock,Mutex}};
use tokio::sync::{Semaphore,SemaphorePermit,Mutex as Async};
mod lifecycle;
mod control;
mod execute;
pub(super) use lifecycle::{open,history};
pub(super) use control::control;
pub(super) use execute::{scenario,observe,Monitor};
static LIMIT:Semaphore=Semaphore::const_new(4);
type Permit=SemaphorePermit<'static>;
pub(super) fn reserve()->Result<Permit>{
    LIMIT.try_acquire().map_err(|_|StatusCode::TOO_MANY_REQUESTS)
}
struct Live{
    player:Player,scope:V,lease:String,touched:Instant,detached:bool,_permit:Permit,
}
impl Live{
    fn disconnected(&self)->bool{self.detached||self.touched.elapsed()>=Duration::from_secs(90)}
    fn valid(&self,scope:&scope::Scope)->bool{
        scope.keys.contains(&self.player.key)&&site::binding(&scope.dir).ok().as_ref()==Some(&self.player.binding)
    }
}
type Slot=Arc<Async<Option<Live>>>;
static RUNS:LazyLock<Mutex<HashMap<String,Slot>>>=LazyLock::new(Default::default);
fn remove(id:&str){
    if let Ok(mut all)=RUNS.lock(){all.remove(id);}
}
pub(super) fn busy(id:&str)->bool{
    RUNS.lock().map_or(true,|r|r.contains_key(id))||execute::running(id)
}
async fn end(id:&str,row:&mut Option<Live>)->Result<bool>{
    let Some(mut run)=row.take()else{return Err(MISSING)};
    let video=run.player.finish(id).await;
    run.player.close().await;
    remove(id);
    video
}
pub(crate) async fn shutdown(){
    let entries=RUNS.lock().map(|all|all.clone()).unwrap_or_default();
    let mut set=tokio::task::JoinSet::new();
    for (id,slot) in entries{
        set.spawn(async move{let _=end(&id,&mut *slot.lock().await).await;});
    }
    while set.join_next().await.is_some(){}
}
