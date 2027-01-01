use super::*;

pub(super) struct Report{
    pub spill:Option<readback::Store>,
    pub nudges:Option<repetition::Nudges>,
    cache:Option<omh_guard::CachePrefixGuard>,
    cache_result:V,
    requests:usize,
    measured:usize,
    input:u64,
    output:u64,
    pub retried:bool,
}
impl Report{
    pub fn new(flags:settings::OmhFlags,plan_at:u64)->Self{
        Self{
            spill:flags.spill_pruner.then(readback::Store::default),
            nudges:flags.repeat_tool_reminder.then(||repetition::Nudges::new(plan_at)),
            cache:flags.prompt_cache_guard.then(omh_guard::CachePrefixGuard::default),
            cache_result:V::Null,requests:0,measured:0,input:0,output:0,retried:false,
        }
    }
    pub fn start(&mut self,doc:&V,body:&V,messages:&[V]){
        self.requests+=1;
        if let Some(guard)=self.cache.as_mut(){
            let tools=body.get("tools").map(V::to_string).unwrap_or_default();
            let system=omh_guard::extract_system_prompt(messages);
            // Retries and tool-budget exhaustion may deliberately drop tools. Only the opening request
            // is comparable to the opening request of the previous turn.
            if self.requests==1{self.cache_result=cache::first(doc,system,&tools)}
            guard.check(system,&tools);
        }
    }
    pub fn record(&mut self,out:&stream::Output){
        if let Some((input,output))=out.usage{
            self.input+=input;
            self.output+=output;
            self.measured+=1;
        }
    }
    pub fn finish(self)->V{
        let mut result=json!({"requests":self.requests,"measured":self.measured,"emptyRetry":self.retried});
        if self.measured>0{
            result["tokens"]=json!({"input":self.input,"output":self.output});
        }
        if let Some(cache)=self.cache{
            let mut row=self.cache_result;
            row["checks"]=json!(self.requests);
            row["changes"]=json!(num(&row["changes"])+cache.breaks() as u64);
            result["cache"]=row;
        }
        if let Some(nudges)=self.nudges{result["tools"]=nudges.metrics()}
        if let Some(store)=self.spill{
            result["readback"]=json!({"saved":store.count(),"failed":store.failed});
        }
        result
    }
}
