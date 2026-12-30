use super::*;
impl Tagged{
    pub(super) fn record(&mut self,at:i64,percent:V,message:String){
        if let Some(h)=self.row["history"].as_array_mut(){
            if h.len()>=100{h.remove(0);}
            h.push(json!({"at":at,"percent":percent,"message":message}));
        }
        self.row["percent"]=percent;
        self.row["message"]=json!(message);
    }
    pub(in crate::history::goal) fn finish(&mut self,at:i64,p:&V){
        let final_reply=self.reply||p["last_agent_message"].as_str()
            .is_some_and(|s|super::super::super::clean::message("assistant",s).is_some());
        self.finish_known(at,final_reply)
    }
    pub(in crate::history::goal) fn finish_known(&mut self,at:i64,final_reply:bool){
        let steps=&self.row["steps"];
        let unfinished=self.failed_checks||steps["done"].as_u64()<steps["total"].as_u64();
        if final_reply&&!unfinished{
            if let Some(msg)=self.candidate.take(){
                self.record(at,json!(100),msg);
                self.end(at,"done");
                return
            }
            if self.row["history"].as_array().is_none_or(Vec::is_empty){
                self.end(at,"no-report");
                return
            }
        }
        self.row["reason"]=json!(if !final_reply{"reply"}else if unfinished{"checks"}else{"report"});
        self.end(at,"unverified")
    }
}
