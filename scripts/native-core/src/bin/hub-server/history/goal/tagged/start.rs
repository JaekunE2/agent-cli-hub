use super::*;
impl Tagged{
    pub(in crate::history::goal) fn start(&mut self,id:&str,agent:&str,at:i64,turn:&str)->bool{
        if !remember(&mut self.ids,id){return false}
        self.acknowledged=false;
        self.failed_checks=false;
        self.steered=!turn.is_empty()&&!self.row.is_null()&&self.turn==turn;
        if !self.row.is_null(){
            let mut prev=self.row.take();
            if let Some(row)=prev.as_object_mut(){row.remove("confirming");}
            if prev["endedAt"].is_null(){
                if self.steered{prev["steeredAt"]=at.into()}
                prev["status"]=json!("answered");
                prev["endedAt"]=json!(at);
            }
            if self.recent.len()>=14{self.recent.pop_back();}
            self.recent.push_front(prev)
        }
        self.turn=turn.into();
        self.calls.clear();
        self.candidate=None;self.reply=false;
        self.row=json!({"agent":agent,"channel":"terminal","requestId":id,"waits":[],
            "status":"running","startedAt":at,"changedAt":at,"percent":null,
            "history":[],"message":"","toolCountsVersion":2});
        true
    }
    pub(in crate::history::goal) fn has_candidate(&self)->bool{self.candidate.is_some()}
    pub(in crate::history::goal) fn tool(&mut self,p:&V,at:i64)->bool{
        if let Some(id)=p["id"].as_str().or_else(||p["call_id"].as_str()).filter(|id|!id.is_empty()){
            if !remember(&mut self.calls,id){return false}
        }
        self.reply=false;self.candidate=None;
        if let Some(row)=self.row.as_object_mut(){row.remove("confirming");}
        activity::record(&mut self.row,p,at);true
    }
}
