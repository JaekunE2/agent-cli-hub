use super::{*,omh_guard::*};
use std::collections::HashSet;
mod build;

pub(super) struct Nudges{
    tracker:RepeatToolTracker,
    failures:FailureClusterMatrix,
    seen:HashSet<String>,
    budget:NudgeBudget,
    count:u32,
    progress_at:u64,
}

impl Nudges{
    pub fn new(plan_at:u64)->Self{
        let progress_at=plan_at.min(now());
        Self{tracker:Default::default(),failures:Default::default(),seen:HashSet::new(),
            budget:NudgeBudget::new(progress_at,3,0),count:0,progress_at}
    }
    pub fn failure(&mut self,error:&str,token:&str){
        self.failures.record(error,token);
    }
    pub fn observe(&mut self,f:&V,raw:&str,token:&str)->Option<String>{
        let value=serde_json::from_str::<V>(raw).unwrap_or_default();
        let repeat=self.tracker.record(text(&f["name"]),text(&f["arguments"]));
        let mut note=None;
        if value["ok"]==false||!text(&value["error"]).is_empty(){
            let msg=["stderr","error","stdout"].into_iter().map(|k|text(&value[k]))
                .find(|s|!s.is_empty()).unwrap_or("Tool returned failure");
            let mut consider=|cluster:&FailureCluster|{
                if note.is_none() && matches!(cluster.count,3|5|8){
                    note=Some(format!("[failure-mender] Failure {} recurred {} times. Inspect its cause before another attempt.",
                        &cluster.key[..12],cluster.count));
                }
            };
            if let Some(groups)=build::causes(f,&value,msg,token){
                for (key,kind) in groups {
                    if let Some(cluster)=self.failures.record_build(key,kind){consider(cluster)}
                }
            }else{
                consider(self.failures.record(msg,token));
            }
        }else if self.seen.insert(crate::schedule::storage::digest(raw.as_bytes())){
            // New evidence replenishes the budget. Re-reading the same results does not.
            self.progress_at=now().max(self.progress_at.saturating_add(1));
            self.budget.reset_for_plan(self.progress_at);
        }
        let message=repeat.or(note)?;
        if !self.budget.try_consume(now().max(self.progress_at)){return None}
        self.count+=1;
        Some(message)
    }
    pub fn metrics(&self)->V{
        let clusters=self.failures.clusters().into_iter().take(8)
            .map(|v|match v.kind{
                Some(kind)=>json!({"key":v.key,"count":v.count,"kind":kind}),
                None=>json!({"key":v.key,"count":v.count}),
            }).collect::<Vec<_>>();
        json!({"reminders":self.count,"failureGroups":self.failures.len(),"clusters":clusters})
    }
}
#[cfg(test)] mod tests;
