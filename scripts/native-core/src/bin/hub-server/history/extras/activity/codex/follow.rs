use super::*;
use crate::history::extras::activity::calls::{field,decode};
#[derive(Clone)]
pub(in crate::history::extras::activity) struct Follow{id:String,tool:String,target:String}
impl Activity{
    pub(in crate::history::extras::activity) fn follow(&mut self,id:&str,name:&str,input:&V){
        let args=decode(input);
        let dst=field(&args,"id target agent_id");
        if dst.len()>160{return}
        if self.follow.len()>=128{self.follow.pop_front();}
        self.follow.push_back(Follow{id:id.into(),tool:name.into(),target:dst.into()});
    }
    pub(in crate::history::extras::activity) fn observed(&mut self,id:&str,p:&V,ts:i64)->bool{
        let Some(at)=self.follow.iter().position(|f|f.id==id)else{return false};
        let Some(f)=self.follow.remove(at)else{return false};
        let out=decode(&p["output"]);
        if p["is_error"]==true||!out.is_object()||!out["error"].is_null(){return true}
        for t in &mut self.tasks{
            let Some(to)=t["targetSessionId"].as_str()else{continue};
            let addressed=to==f.target||t["_path"]==f.target;
            match f.tool.as_str(){
                "send_input" if addressed=>update(t,"running",ts,""),
                "close_agent" if addressed=>update(t,"stopped",ts,""),
                "wait_agent"|"wait"=>{
                    let status=&out["status"][to];
                    if status=="completed"||status.get("completed").is_some(){
                        update(t,"done",ts,text(&status["completed"]))
                    }else if status=="shutdown"||status=="notFound"||status.get("errored").is_some(){
                        update(t,"stopped",ts,text(&status["errored"]))
                    }
                }
                _=>{}
            }
        }
        true
    }
}
