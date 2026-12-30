#[cfg(test)]
mod tests;
use super::*;
use crate::history::goal::Goal;
impl Counters{
    pub(super) fn record(&self,before:Option<Summary>,agent:&str,turn:&V,goal:&mut Goal){
        let Some(cur)=self.value else{return};
        let prev=before.unwrap_or_default();
        if cur.total<=prev.total{return}
        let mut delta=cur;
        for (v,old) in delta.parts.iter_mut().zip(prev.parts){
            let Some(count)=v.checked_sub(old)else{return};
            *v=count;
        }
        let [input,output,cached,write]=delta.parts;
        let (tokens,cost)=match agent{
            "codex"=>(input+cached+output,crate::dashboard::home::codex::request_cost(
                self.weekly.current_model(),input,cached,output)),
            "agy"|"claude"=>(input+output+cached+write,Some(delta.estimate(agent))),
            _=>return
        };
        if tokens>0{goal.add_usage(agent,turn,tokens,cost)}
    }
}
