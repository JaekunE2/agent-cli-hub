use super::{V,Source,json};
use chrono::Datelike;
use std::collections::{BTreeMap,HashMap};
mod render;
mod cache;
mod event;
mod smart;
mod project;
pub(super) use cache::remember;
pub(crate) use cache::{annotate,claim,retry,entry};
pub(crate) use project::decorate;
const MAX:u64=9_007_199_254_740_991;
const MAX_DAYS:usize=14;
fn date_key(d:chrono::NaiveDate)->i32{
    d.year()*10000+d.month() as i32*100+d.day() as i32
}
pub(super) fn day_key_with_offset(ts:&str,offset_min:i64)->Option<i32>{
    let utc=chrono::DateTime::parse_from_rfc3339(ts).ok()?.naive_utc();
    let local=utc.checked_sub_signed(chrono::Duration::minutes(offset_min))?;
    Some(date_key(local.date()))
}
pub(super) fn day_key(ts:&str)->Option<i32>{
    day_key_with_offset(ts,crate::local_time::offset().unwrap_or(0))
}
pub(super) fn today_key()->Option<i32>{
    crate::local_time::now().map(|dt|date_key(dt.date()))
}
#[derive(Default,Clone,Copy,PartialEq)]
pub(super) struct Summary{parts:[u64;4],total:u64}
impl Summary{
    fn add(&mut self,other:Self){
        for (v,n) in self.parts.iter_mut().zip(other.parts){*v=v.saturating_add(n).min(MAX)}
        self.total=self.total.saturating_add(other.total).min(MAX);
    }
    fn delta_from(self,prev:Option<Self>)->Option<Self>{
        let Some(p)=prev else{return (self.total>0).then_some(self)};
        if self.total<=p.total{return None}
        let mut parts=[0u64;4];
        for (d,(a,b)) in parts.iter_mut().zip(self.parts.iter().zip(p.parts)){
            *d=a.saturating_sub(b);
        }
        let total=self.total.saturating_sub(p.total).max(parts.iter().sum()).min(MAX);
        (total>0).then_some(Self{parts,total})
    }
}
fn codex_summary(u:&V,reasoning:bool)->Summary{
    let [input,read,write,output,reason,total]=["input_tokens","cached_input_tokens","cache_write_input_tokens",
        "output_tokens","reasoning_output_tokens","total_tokens"].map(|k|n(&u[k]));
    let out=if !reasoning||total==input+output+reason{output+reason}else{output};
    let parts=[input.saturating_sub(read),out,read,write];
    let total=total.max(parts.iter().sum()).min(MAX);
    Summary{parts,total}
}
#[derive(Default,Clone)]
pub(super) struct Counters{
    value:Option<Summary>,
    by_day:BTreeMap<i32,Summary>,
    seen:HashMap<String,[u64;4]>,
    overflow:bool,
    pub(in crate::history) weekly:crate::dashboard::home::codex::tokens::Cursor,
}
fn n(v:&V)->u64{v.as_u64().unwrap_or(0).min(MAX)}
impl Counters{
    pub(super) fn today_summary(&self)->Option<Summary>{
        let day=today_key()?;
        self.by_day.get(&day).copied().filter(|s|s.total>0)
    }
    pub(super) fn view(&self,agent:&str)->Option<V>{self.value?.view_with_today(agent,self.today_summary())}
    fn add_day(&mut self,day:Option<i32>,delta:Summary){
        let Some(day)=day.filter(|_|delta.total>0)else{return};
        self.by_day.entry(day).or_default().add(delta);
        while self.by_day.len()>MAX_DAYS{self.by_day.pop_first();}
    }
    fn codex(&mut self,u:&V,last:Option<&V>,reasoning:bool,day:Option<i32>){
        let prev=self.value;
        let cur=codex_summary(u,reasoning);
        let updated=prev.is_none_or(|r|r.total<=cur.total);
        if updated{self.value=Some(cur)}
        let delta=match prev{
            Some(_)=>cur.delta_from(prev),
            None=>last.filter(|v|v.is_object()).map(|l|codex_summary(l,reasoning)).filter(|s|s.total>0)
                .or_else(||(cur.total>0).then_some(cur)),
        };
        if updated{
            if let Some(d)=delta{self.add_day(day,d)}
        }
    }
    fn increment(&mut self,key:Option<String>,mut parts:[u64;4],day:Option<i32>){
        if self.overflow{return}
        if let Some(key)=key{
            // Stop reporting rather than overcount when deduplication cannot be guaranteed.
            if key.len()>256||self.seen.len()>=32768&&!self.seen.contains_key(&key){
                self.value=None;self.by_day.clear();self.overflow=true;self.seen=HashMap::new();return
            }
            let prev=self.seen.entry(key).or_default();
            for (new,old) in parts.iter_mut().zip(prev.iter_mut()){
                let delta=new.saturating_sub(*old);
                *old+=delta;
                *new=delta;
            }
        }
        let delta=Summary{parts,total:parts.iter().sum()};
        self.value.get_or_insert_with(Default::default).add(delta);
        self.add_day(day,delta);
    }
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn day_key_respects_local_midnight(){
        // KST (UTC+9) => local_time::offset() == -540
        assert_eq!(day_key_with_offset("2026-12-30T14:59:59Z",-540),Some(20261230));
        assert_eq!(day_key_with_offset("2026-12-30T15:00:00Z",-540),Some(20261231));
        assert_eq!(day_key_with_offset("invalid",-540),None);
    }
    #[test]
    fn same_day_accumulation_and_prior_day_separation(){
        let mut c=Counters::default();
        let d1=day_key_with_offset("2026-12-30T14:50:00Z",-540);
        let d2=day_key_with_offset("2026-12-30T15:10:00Z",-540);
        let d2_later=day_key_with_offset("2026-12-30T18:00:00Z",-540);
        c.increment(Some("m1".into()),[100,20,10,5],d1);
        c.increment(Some("m1".into()),[100,20,10,5],d1); // dedup repeat
        c.increment(Some("m2".into()),[50,10,0,0],d2);
        c.increment(Some("m3".into()),[25,15,5,0],d2_later);
        assert_eq!(c.value.unwrap().total,240);
        assert_eq!(c.by_day.get(&20261230).unwrap().total,135);
        assert_eq!(c.by_day.get(&20261231).unwrap().total,105);
        assert_eq!(c.by_day.get(&20261231).unwrap().parts,[75,25,5,0]);
    }
    #[test]
    fn codex_tracks_last_and_delta_without_double_counting(){
        let mut c=Counters::default();
        let d1=day_key_with_offset("2026-12-29T10:00:00Z",0);
        let d2=day_key_with_offset("2026-12-30T01:00:00Z",0);
        let u1=json!({"input_tokens":100,"cached_input_tokens":20,"output_tokens":50,"total_tokens":150});
        let last1=json!({"input_tokens":40,"cached_input_tokens":10,"output_tokens":20,"total_tokens":60});
        c.codex(&u1,Some(&last1),true,d1);
        c.codex(&u1,Some(&last1),true,d1); // repeated event must not double count
        let u2=json!({"input_tokens":180,"cached_input_tokens":50,"output_tokens":70,"total_tokens":250});
        c.codex(&u2,None,true,d2);
        assert_eq!(c.by_day.get(&20261229).unwrap().total,60);
        assert_eq!(c.by_day.get(&20261230).unwrap().total,100);
        assert_eq!(c.value.unwrap().total,250);
    }
    #[test]
    fn by_day_is_bounded_to_latest_14_days(){
        let mut c=Counters::default();
        for i in 1..=20{
            c.add_day(Some(20261200+i),Summary{parts:[10,0,0,0],total:10});
        }
        assert_eq!(c.by_day.len(),MAX_DAYS);
        assert_eq!(c.by_day.first_key_value().map(|(k,_)|*k),Some(20261207));
        assert_eq!(c.by_day.last_key_value().map(|(k,_)|*k),Some(20261220));
    }
    #[test]
    fn view_with_today_emits_expected_fields(){
        let total=Summary{parts:[1000,500,200,100],total:1800};
        let today=Summary{parts:[300,200,100,0],total:600};
        let with=total.view_with_today("claude",Some(today)).unwrap();
        assert_eq!(with["today"],json!({"input":300,"output":200,"cacheRead":100,"cacheWrite":0,"total":600,"short":"600"}));
        let without=total.view_with_today("claude",None).unwrap();
        assert!(without.get("today").is_none());
    }
}
