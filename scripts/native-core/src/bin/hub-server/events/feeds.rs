use super::{Hub,publish};
use serde_json::json;
use std::{sync::atomic::{AtomicI64,Ordering::Relaxed},path::Path,time::SystemTime};
static GPU_UNTIL:AtomicI64=AtomicI64::new(0);
pub(crate) fn gpu_open(){GPU_UNTIL.store(crate::usage::millis()+15_000,Relaxed);}
type Stamp=(SystemTime,u64);
fn stamp(p:&Path)->Option<Stamp>{
    let m=crate::history::files::plain(p)?;
    Some((m.modified().ok()?,m.len()))
}
#[derive(Default)]
pub(super) struct Feeds{gpu:Option<Stamp>,recent:Option<Vec<Option<Stamp>>>}
impl Feeds{
    pub(super) fn tick(&mut self,h:&Hub,recent:bool){
        let path=crate::remote::gpu_queue(h.port);
        let next=stamp(Path::new(&path));
        // Only a visible GPU panel renews the request for live device readings.
        if next!=self.gpu||GPU_UNTIL.load(Relaxed)>crate::usage::millis(){
            publish(&h.bus,"gpu",&json!({}));
        }
        self.gpu=next;
        if !recent{return}
        let Some(list)=crate::history::catalog::cached()else{return};
        let mut state=vec![];
        let mut dirs=std::collections::BTreeSet::new();
        for src in list.files.iter().take(40){
            state.push(stamp(&src.path));
            if let Some(dir)=src.path.parent(){dirs.insert(dir);}
        }
        for p in dirs{state.push(stamp(p));}
        if self.recent.as_ref().is_some_and(|old|old!=&state){
            publish(&h.bus,"recent",&json!({}));
        }
        self.recent=Some(state);
    }
}
