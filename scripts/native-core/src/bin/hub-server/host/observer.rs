use super::Pty;
use futures_util::{stream,StreamExt};
use serde_json::{Value as V,json};
use std::{collections::HashMap,sync::{Arc,Mutex},time::{Duration,Instant}};
#[path="../../ptyhost/approval/timeline/model.rs"]mod model;
#[path="../../ptyhost/approval/timeline/state.rs"]mod state;
mod screen;
mod confirm;
mod sample;
use sample::{Sample,Target};
#[cfg(test)]mod tests;

#[derive(Default)]
struct Batch{
    samples:HashMap<Target,Sample>,
    running:bool,
}
#[derive(Default)]
pub(crate) struct Cache(Option<Arc<Mutex<Batch>>>);
impl Cache{
    pub(super) fn new(info:&V)->Self{
        // Older Rust PTYs already implement identity-bound, read-only /screen.
        let legacy=info["modelObservation"]!=true&&info["snapshot"]==true&&info["quickApproval"]==true;
        Self(legacy.then(Default::default))
    }
}
impl Batch{
    fn plan(&mut self,rows:&mut [V],now:Instant)->Vec<Target>{
        let mut old=std::mem::take(&mut self.samples);
        let mut jobs=vec![];
        for row in rows{
            let Some(target)=Target::from_row(row)else{continue};
            let mut sample=old.remove(&target).unwrap_or_default();
            if !self.running&&sample.due(row,now){jobs.push(target.clone())}
            sample.apply(row);
            self.samples.insert(target,sample);
        }
        self.running|=!jobs.is_empty();
        jobs
    }
}

impl Pty{
    // UI snapshots only. Never wait for a terminal while building overview/recent.
    pub(crate) fn observe_models(&self,key:&str,rows:&mut [V]){
        let Some(cache)=&self.models.0 else{return};
        let jobs=match cache.lock(){
            Ok(mut batch)=>batch.plan(rows,Instant::now()),
            Err(_)=>return,
        };
        if jobs.is_empty(){return}
        let (cache,client,port,token)=(cache.clone(),self.client.clone(),self.port,key.to_owned());
        tokio::spawn(async move{
            let (cache,client,token)=(&cache,&client,token.as_str());
            stream::iter(jobs).for_each_concurrent(2,|target|async move{
                let result=screen::read(client,port,token,&target).await;
                if let Ok(mut batch)=cache.lock(){
                    if let Some(sample)=batch.samples.get_mut(&target){sample.record(result)}
                }
            }).await;
            if let Ok(mut batch)=cache.lock(){batch.running=false;};
        });
    }
}
