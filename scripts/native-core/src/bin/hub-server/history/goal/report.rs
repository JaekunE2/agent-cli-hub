#[cfg(test)]
mod tests;
use super::*;
use std::collections::{HashMap,HashSet};
mod resume;
#[derive(Default)]
pub(in crate::history) struct Report{
    state:tagged::Tagged,unresolved:HashSet<String>,active:HashMap<String,u32>,
}
impl Report{
    pub fn new(id:&str,agent:&str,channel:&str,source:&str,at:i64)->Self{
        let mut r=Self::default();
        r.state.row=json!({"requestId":id,"agent":agent,"channel":channel,"source":source,"status":"running",
            "startedAt":at,"changedAt":at,"percent":null,"message":"","history":[],"waits":[],"toolCountsVersion":2});
        r
    }
    pub fn value(&self)->&V{&self.state.row}
    pub fn report(&mut self,line:&str,at:i64)->bool{
        self.state.report(line,at)
    }
    pub fn snapshot(&mut self,at:i64)->V{
        let v=&mut self.state.row;
        let time=at.max(v["changedAt"].as_i64().unwrap_or(0).saturating_add(1));
        v["changedAt"]=json!(time);v.clone()
    }
    pub fn tool(&mut self,name:&str,status:&str,at:i64){
        if status=="running"{
            *self.active.entry(name.into()).or_default()+=1;
            self.state.tool(&json!({"name":name}),at);
        }else{
            if let Some(n)=self.active.get_mut(name){*n-=1;if *n==0{self.active.remove(name);}}
            if matches!(status,"stopped"|"failed"|"error"){self.unresolved.insert(name.into());}
            else{self.unresolved.remove(name);}
        }
    }
    pub fn waiting(&mut self,waiting:bool,at:i64)->bool{
        let r=&mut self.state.row;
        if !r["endedAt"].is_null()||waiting==(r["status"]=="waiting"){return false}
        if waiting{
            r["status"]=json!("waiting");
            r["waitingSince"]=json!(at);
        }else{
            if let Some(start)=r["waitingSince"].take().as_i64().filter(|s|*s<at){
                let spans=r["waits"].as_array_mut().unwrap();
                let overflow=spans.len()>=64;
                if overflow{spans.remove(0);}
                spans.push(json!({"kind":"waiting","start":start,"end":at}));
                if overflow{r["partialWaits"]=json!(true)}
            }
            r["status"]=json!("running");
        }
        true
    }
    pub fn finish(&mut self,reply:&str,status:&str,at:i64){
        if status!="waiting"{self.waiting(false,at);}
        let v=&mut self.state.row;
        if let Some(row)=v.as_object_mut(){row.remove("confirming");}
        match status{
            "done" if self.unresolved.is_empty()&&self.active.is_empty()=>self.state.finish(at,&json!({"last_agent_message":reply})),
            "waiting"|"approval"=>{
                v["status"]=json!(status);
                v["waitingSince"]=json!(at);
            }
            _=>{
                if status=="done"{v["reason"]=json!("checks")}
                v["status"]=json!(match status{"stopped"=>"stopped","done"=>"unverified",_=>"failed"});
                v["endedAt"]=json!(at);
            }
        }
    }
}
