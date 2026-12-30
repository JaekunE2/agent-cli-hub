use super::*;
use std::collections::BTreeMap;
#[derive(Default)]
pub(super) struct Groups{
    rows:BTreeMap<(&'static str,&'static str),Value>,
    pub(super) last:Value,
}
impl Groups{
    pub(super) fn flush(&mut self,now:i64,all:bool)->Vec<Value>{
        let mut out=vec![];
        self.rows.retain(|_,v|{
            let keep=!all&&now.saturating_sub(v["first"].as_i64().unwrap_or(0))<60_000;
            if !keep&&v["count"].as_u64().unwrap_or(0)>1{out.push(v.clone());}
            keep
        });
        out
    }
    pub(super) fn add(&mut self,tag:&'static str,code:&'static str,now:i64)->Vec<Value>{
        let mut out=self.flush(now,false);
        if self.rows.len()>=128&&!self.rows.contains_key(&(tag,code)){return out}
        let v=self.rows.entry((tag,code)).or_insert_with(||json!({
            "tag":tag,"code":code,"first":now,"count":0
        }));
        let n=v["count"].as_u64().unwrap_or_default().saturating_add(1);
        v["count"]=n.into();
        v["at"]=now.into();
        self.last=v.clone();
        if n==1{out.push(v.clone())}
        out
    }
}
