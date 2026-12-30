use super::*;
mod marker;
mod start;
mod lifecycle;
#[derive(Default,Clone)]
pub(super) struct Tagged{
    pub(super) row:V,pub(super) turn:String,ids:VecDeque<String>,calls:VecDeque<String>,
    pub(super) recent:VecDeque<V>,
    pub(super) failed_checks:bool,pub(super) acknowledged:bool,pub(super) steered:bool,candidate:Option<String>,reply:bool,
}
impl Tagged{
    pub(super) fn observe(&mut self,e:&V,message:Option<&str>,turn:&str,last:i64)->bool{
        let p=&e["payload"];
        if let Some(id)=message.filter(|_|p["role"]=="user").and_then(super::super::clean::request){
            let Some(at)=time(e).filter(|t|*t>=last)else{return false};
            return self.start(id,"codex",at,turn)
        }
        if self.row.is_null()||self.turn!=turn||self.row["status"]!="running"{return false}
        let Some(at)=time(e).filter(|t|*t>=last)else{return false};
        match p["type"].as_str().unwrap_or(""){
            "message" if p["role"]=="assistant"=>{
                let Some(text)=message else{return false};
                let changed=self.report(text,at);
                if p["phase"].as_str().is_none_or(|s|s=="final_answer")
                    &&text.lines().map(str::trim).any(|s|!s.is_empty()&&!s.starts_with("[[HUB_PROGRESS|")){self.reply=true}
                if !changed{return false}
            }
            "function_call"|"custom_tool_call"|"local_shell_call"=>{
                if !self.tool(p,at){return false}
            }
            "task_complete"|"turn_complete"=>self.finish(at,p),
            "turn_aborted"=>self.end(at,"stopped"),
            "error" if p["will_retry"]!=true=>self.end(at,"failed"),
            _=>return false,
        }
        self.row["changedAt"]=json!(at);
        true
    }
    fn end(&mut self,at:i64,status:&str){
        if let Some(row)=self.row.as_object_mut(){row.remove("confirming");}
        self.row["status"]=json!(status);
        self.row["endedAt"]=json!(at)
    }
}
