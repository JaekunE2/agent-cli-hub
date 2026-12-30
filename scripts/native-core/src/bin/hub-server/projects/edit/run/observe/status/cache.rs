use super::*;
use std::time::Instant;
#[derive(Default)]
pub(in crate::projects::edit::run::observe) struct Cache{
    seen:HashSet<String>,
    delayed:HashMap<String,Retry>,
}
#[derive(Clone)]
struct Retry{attempt:usize,at:Option<Instant>,session:String}
impl Cache{
    pub(in crate::projects::edit::run::observe) async fn wait(&self){
        let when=self.delayed.values().filter_map(|r|r.at).min();
        if let Some(at)=when{sleep(at.saturating_duration_since(Instant::now())).await}
        else{std::future::pending::<()>().await}
    }
    pub(in crate::projects::edit::run::observe) fn transcript(&mut self,s:&str)->bool{
        if self.delayed.is_empty(){return false}
        let Ok(v)=serde_json::from_str::<V>(s)else{return false};
        let mut found=false;
        for entry in self.delayed.values_mut().filter(|r|v["sessionId"]==r.session){
            entry.at=Some(Instant::now());found=true;
        }
        found
    }
    pub(super) fn done(&mut self,key:String){self.seen.insert(key);}
    pub(super) fn skip(&mut self,key:&str,old:&Cache)->bool{
        if old.seen.contains(key){self.done(key.into());return true}
        let Some(next)=old.delayed.get(key)else{return false};
        if next.at.is_some_and(|t|t<=Instant::now()){return false}
        self.delayed.insert(key.into(),next.clone());
        true
    }
    pub(super) fn later(&mut self,key:String,sid:&str,previous:&Cache){
        let n=previous.delayed.get(&key).map_or(0,|r|r.attempt);
        let at=[440,1100,2500,6000,15000].get(n).map(|&ms|Instant::now()+Duration::from_millis(ms));
        self.delayed.insert(key,Retry{at,session:sid.into(),attempt:n.saturating_add(1)});
    }
}
#[test]
fn dormant_only_wakes_for_matching_transcript(){
    let mut old=Cache::default();
    for _ in 0..8{
        let mut next=Cache::default();
        next.later("turn".into(),"a",&old);
        old=next
    }
    let mut current=Cache::default();
    assert!(current.skip("turn",&old));
    assert!(!old.transcript(r#"{"sessionId":"b"}"#));
    assert!(old.transcript(r#"{"sessionId":"a"}"#));
    assert!(!Cache::default().skip("turn",&old));
}
