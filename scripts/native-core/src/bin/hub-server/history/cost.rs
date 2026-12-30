use super::{V,Source,json};
use std::collections::HashMap;
mod render;
mod cache;
mod event;
mod smart;
mod project;
pub(super) use cache::remember;
pub(crate) use cache::{annotate,claim,retry,entry};
pub(crate) use project::decorate;
const MAX:u64=9_007_199_254_740_991;
#[derive(Default,Clone,Copy,PartialEq)]
struct Summary{parts:[u64;4],total:u64}
impl Summary{
    fn add(&mut self,other:Self){
        for (v,n) in self.parts.iter_mut().zip(other.parts){*v=v.saturating_add(n).min(MAX)}
        self.total=self.total.saturating_add(other.total).min(MAX);
    }
}
#[derive(Default,Clone)]
pub(super) struct Counters{
    value:Option<Summary>,
    seen:HashMap<String,[u64;4]>,
    overflow:bool,
    pub(in crate::history) weekly:crate::dashboard::home::codex::tokens::Cursor,
}
fn n(v:&V)->u64{v.as_u64().unwrap_or(0).min(MAX)}
impl Counters{
    pub(super) fn view(&self,agent:&str)->Option<V>{self.value?.view(agent)}
    fn codex(&mut self,u:&V,reasoning:bool){
        let [input,read,write,output,reason,total]=["input_tokens","cached_input_tokens","cache_write_input_tokens",
            "output_tokens","reasoning_output_tokens","total_tokens"].map(|k|n(&u[k]));
        let out=if !reasoning||total==input+output+reason{output+reason}else{output};
        let parts=[input.saturating_sub(read),out,read,write];
        let total=total.max(parts.iter().sum()).min(MAX);
        if self.value.is_none_or(|r|r.total<=total){self.value=Some(Summary{parts,total})}
    }
    fn increment(&mut self,key:Option<String>,mut parts:[u64;4]){
        if self.overflow{return}
        if let Some(key)=key{
            // Stop reporting rather than overcount when deduplication cannot be guaranteed.
            if key.len()>256||self.seen.len()>=32768&&!self.seen.contains_key(&key){
                self.value=None;self.overflow=true;self.seen=HashMap::new();return
            }
            let prev=self.seen.entry(key).or_default();
            for (new,old) in parts.iter_mut().zip(prev.iter_mut()){
                let delta=new.saturating_sub(*old);
                *old+=delta;
                *new=delta;
            }
        }
        self.value.get_or_insert_with(Default::default).add(Summary{parts,total:parts.iter().sum()});
    }
}
