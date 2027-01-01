use super::*;
pub(in crate::history::cost) fn merge(p:&V,live:Option<Summary>)->Option<Summary>{
    let mut v=live.unwrap_or_default();
    for (a,k) in v.parts.iter_mut().zip(["input","output","cacheRead","cacheWrite"]){*a=(*a).max(n(&p[k]))}
    v.total=v.total.max(n(&p["total"])).max(v.parts.iter().sum()).min(MAX);
    (v.total>0||p["reported"]==true||live.is_some()).then_some(v)
}
#[derive(Default,Clone)]
pub(super) struct Group{
    pub total:Summary,
    today:Summary,
    today_missing:usize,
    pub sessions:usize,
    by:HashMap<String,Summary>,
    missing:usize,
}
impl Group{
    pub fn add(&mut self,agent:&str,item:Option<Summary>,today:Option<Summary>){
        if let Some(t)=today{self.today.add(t)}else{self.today_missing+=1}
        if let Some(row)=item{
            self.total.add(row);
            self.by.entry(agent.into()).or_default().add(row);
            self.sessions+=1;
        }else{self.missing+=1}
    }
    pub fn join(&mut self,item:&Self){
        self.total.add(item.total);
        self.today.add(item.today);
        self.today_missing+=item.today_missing;
        self.sessions+=item.sessions;
        self.missing+=item.missing;
        for (k,v) in &item.by{self.by.entry(k.clone()).or_default().add(*v)}
    }
    pub fn view(&self)->V{
        let mut out=json!({"total":self.total.usage(),"sessions":self.sessions,"unmeasured":self.missing,"byAgent":{}});
        if self.today.total>0{out["today"]=self.today.usage()}
        if self.today_missing>0{out["todayUnmeasured"]=json!(self.today_missing)}
        let (mut usd,mut count)=(0f64,0u64);
        for (agent,v) in &self.by{
            out["byAgent"][agent]=v.usage();
            if matches!(agent.as_str(),"codex"|"claude"|"agy"){
                count=count.saturating_add(v.parts.iter().sum());
                usd+=v.estimate(agent);
            }
        }
        if count>0{out["estimateUsd"]=json!((usd*1e6).round()/1e6)}
        if count<self.total.total{out["unpricedTokens"]=json!(self.total.total-count)}
        out
    }
}
#[derive(Default)]
pub(super) struct Bucket{all:Group,by:HashMap<String,Group>}
impl Bucket{
    pub fn add(&mut self,role:&str,agent:&str,usage:Option<Summary>,today:Option<Summary>){
        self.all.add(agent,usage,today);
        self.by.entry(role.into()).or_default().add(agent,usage,today);
    }
    pub fn view(&self)->V{
        let mut out=self.all.view();
        out["byRole"]=self.by.iter().map(|(k,v)|(k.clone(),v.view())).collect();
        out
    }
}
