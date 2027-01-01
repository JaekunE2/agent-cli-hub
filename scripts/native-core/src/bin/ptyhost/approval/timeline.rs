use super::*;
use std::collections::VecDeque;
mod state;
mod model;
mod selection;
#[cfg(test)]mod tests;
pub(super) use state::settings;
#[derive(Default)]
pub(super) struct Monitor{
    sid:V,
    current:V,
    count:u64,
    recent:VecDeque<V>,
    selected:Option<(u8,u8)>,
}
impl Monitor{
    pub(super) fn update(&mut self,session:&V,values:&V,selection:Option<(u8,u8)>,started:u64){
        if self.sid.is_string()&&self.sid!=*session{*self=Self::default()}
        self.sid=session.clone();
        self.selected=selection;
        let settled=crate::state::now().saturating_sub(started)>2500;
        if values["model"].is_string()&&self.current["model"]!=values["model"]&&
            values["effort"].is_null()&&(self.current["model"].is_string()||self.current["effort"].is_string()){
            self.current["effort"]=json!("");
        }
        let mut changes=vec![];
        for (key,label) in [("model","모델"),("effort","추론"),("mode","모드")]{
            let Some(next)=values[key].as_str()else{continue};
            if self.current[key]==next{continue}
            if self.current[key].is_string()&&settled{
                changes.push(format!("{label} {}",if next.is_empty(){"기본값"}else{next}));
            }
            self.current[key]=json!(next);
        }
        if !changes.is_empty(){self.note("setting",&changes.join(" · "))}
    }
    fn note(&mut self,kind:&str,text:&str){
        let now=crate::state::now();
        if self.recent.back().is_some_and(|r|r["text"]==text&&now.saturating_sub(r["at"].as_u64().unwrap_or(0))<8000){return}
        self.count+=1;
        if self.recent.len()>=12{self.recent.pop_front();}
        self.recent.push_back(json!({"seq":self.count,"kind":kind,"text":text,"at":now}));
    }
    pub(super) fn decorate(&self,row:&mut V){
        if self.sid.is_string()&&self.sid!=row["sessionId"]{return}
        if self.current["model"].is_string(){
            row["modelObserved"]=json!(true);
            if self.current["model"]!=row["model"]{row["effort"]=json!("")}
        }
        if self.current["effort"].is_string(){row["effortObserved"]=json!(true)}
        for k in ["model","effort","mode"]{
            if self.current[k].is_string(){row[k]=self.current[k].clone()}
        }
    }
}
pub(super) use selection::selected;
pub(crate) fn collect(t:&Term,row:&mut V){
    let m=&t.prompt.monitor;
    if m.recent.is_empty()||!row["sessionId"].is_string()||m.sid.is_string()&&m.sid!=row["sessionId"]{return}
    row["_terminalEvents"]=json!(m.recent);
}
pub(crate) fn input(t:&mut Term,data:&str){
    if current(t)&&!t.prompt.used&&t.prompt.block!="login"{t.prompt.monitor.accept(data)}
}
