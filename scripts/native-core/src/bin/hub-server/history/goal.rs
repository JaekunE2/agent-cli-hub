use super::{json,V};
mod activity;
mod evidence;
mod usage;
mod lifecycle;
mod tagged;
mod report;
pub(super) use report::Report;
mod objective;
pub(super) use objective::caption;
mod other;
mod idle;
use std::collections::VecDeque;
fn remember(recent:&mut VecDeque<String>,id:&str)->bool{
    if id.is_empty()||id.len()>256||recent.iter().any(|v|v==id){return false}
    if recent.len()==128{recent.pop_front();}
    recent.push_back(id.into());
    true
}

#[derive(Default,Clone)]
pub struct Goal{
    objective:objective::State,turn_at:Option<i64>,
    tagged:tagged::Tagged,revision:u64,
    pub(in crate::history) agy_report:Option<i64>,agy_reply:Option<i64>,
    model:String,active:bool,turn:String,round:String,row:V,changed:i64,
    turns:VecDeque<String>,calls:VecDeque<String>,
}
fn time(e:&V)->Option<i64>{Some(chrono::DateTime::parse_from_rfc3339(e["timestamp"].as_str()?).ok()?.timestamp_millis())}
impl Goal{
    pub(in crate::history) fn acknowledged(&self)->Option<&str>{
        if !self.tagged.acknowledged{return None}
        self.tagged.row["requestId"].as_str()
    }
    pub fn observe(&mut self,e:&V,message:Option<&str>){
        let p=&e["payload"];
        let kind=p["type"].as_str().unwrap_or("");
        if e["type"]=="compacted"||kind=="context_compacted"{self.tagged.acknowledged=false}
        if e["type"]=="turn_context"||kind=="model_reroute"{
            let key=if kind=="model_reroute"{"to_model"}else{"model"};
            if let Some(model)=p[key].as_str().filter(|m|!m.is_empty()&&m.len()<=160){
                if !self.model.is_empty()&&self.model!=model{self.tagged.acknowledged=false}
                if self.model!=model{self.model=model.into()}
            }
        }
        if e["type"]=="event_msg"||e["type"]=="turn_context"{
            if kind=="task_started"||e["type"]=="turn_context"{
                if let Some(t)=p["turn_id"].as_str(){
                    if time(e).is_some_and(|n|n<self.changed)||!remember(&mut self.turns,t){return}
                    self.turn=t.to_owned();
                    self.turn_at=time(e);
                }
                return
            }
            if matches!(kind,"thread_goal_updated"|"thread_goal_cleared"){
                let Some(at)=time(e).filter(|t|*t>=self.changed)else{return};
                let state=if kind=="thread_goal_cleared"{"cleared"}else{p["goal"]["status"].as_str().unwrap_or("")};
                if self.objective.update(at,state,p["goal"]["objective"].as_str()){self.state(state,at)}
                return
            }
        }else if e["type"]!="response_item"{return}
        if p["turn_id"].as_str().is_some_and(|s|s!=self.turn){return}
        if kind=="message"&&p["role"]=="user"{
            if let Some(m)=message{self.command(e,m)}
        }
        if (matches!(kind,"task_complete"|"turn_complete"|"turn_aborted")||kind=="error"&&p["will_retry"]!=true)&&
            time(e).is_some_and(|n|n>=self.changed&&self.turn_at.is_some_and(|t|n>=t)){self.turn_at=None}
        if self.tagged.observe(e,message,&self.turn,self.changed){
            self.revision+=1;
            self.changed=time(e).unwrap_or(self.changed);
        }
        if !self.active||self.turn.is_empty(){return}
        if kind=="message"&&p["role"]=="user"&&self.round!=self.turn{
            let s=message.unwrap_or("");
            if s.trim_start().starts_with("<codex_internal_context source=\"goal\">"){
                if let Some(at)=time(e).filter(|n|*n>=self.changed&&self.turn_at.is_some_and(|t|*n>=t)){self.begin(at)}
            }
        }
        if self.round!=self.turn||!self.row["endedAt"].is_null(){return}
        match kind{
            "function_call"|"custom_tool_call"|"local_shell_call"=>{
                if let Some(at)=time(e).filter(|t|*t>=self.changed){
                    if let Some(id)=p["call_id"].as_str().filter(|s|!s.is_empty()&&s.len()<=256){
                        if !remember(&mut self.calls,id){return}
                    }
                    self.revision+=1;
                    self.changed=at;
                    activity::record(&mut self.row,p,at)
                }
            }
            "task_complete"|"turn_complete"=>self.end(e,"unverified"),
            "turn_aborted"=>self.end(e,"stopped"),
            "error" if p["will_retry"]!=true=>self.end(e,"failed"),
            _=>{}
        }
    }
}
