use super::*;
use super::super::calls::{field,decode};
#[derive(Clone)]
pub(super) struct Command{step:Option<u64>,hash:String,daemon:bool,schedule:bool,title:String}
fn hash(s:&str)->String{crate::remote_rows::hash(s.trim().as_bytes())}
impl Memory{
    pub(super) fn resolve(&self,cmd:Option<&str>,step:Option<u64>)->(bool,bool,&str){
        let command=step.and_then(|k|self.calls.iter().rev().find(|c|c.step==Some(k)))
            .or_else(||cmd.map(hash).and_then(|h|self.calls.iter().rev().find(|c|c.hash==h)));
        let scheduled=self.schedule&&cmd.is_none();
        command.map_or((scheduled,scheduled,""),|c|(c.schedule,c.daemon,c.title.as_str()))
    }
}
impl Activity{
    pub(super) fn command(&mut self,p:&V,e:&V,ts:i64,i:usize){
        let mut name=field(p,"name tool_name");
        if name.is_empty(){name=text(&p["function"]["name"])}
        name=name.split("__").last().unwrap_or("").rsplit('.').next().unwrap_or("");
        if name.is_empty(){return}
        let step=e["step_index"].as_u64().and_then(|n|n.checked_add(i as u64+1));
        let label=field(p,"id call_id tool_call_id");
        let key=if label.is_empty(){step.map(|n|format!("agy:{n}")).unwrap_or_default()}else{label.into()};
        let input=p.get("args").or_else(||p.get("input")).or_else(||p.get("arguments")).unwrap_or(&p["function"]["arguments"]);
        let call=if matches!(name,"invoke_subagent"|"spawn_agent"|"swarm"|"Agent"|"Task"){
            json!({"id":key,"name":name,"arguments":input,"result":p["result"]})
        }else{json!({"id":key,"name":name})};
        self.call("agy",&call,ts);
        let schedule=name=="schedule";
        self.agy.schedule=schedule;
        if !schedule&&name!="run_command"{return}
        let b=decode(input);
        let cmd=&b[if schedule{"Prompt"}else{"CommandLine"}];
        let value=decode(cmd);
        let digest=hash(value.as_str().unwrap_or_else(||text(cmd)));
        let title=crate::redaction::clean(text(&b["toolSummary"]),"").chars().take(120).collect();
        let daemon=schedule||decode(&b["IsDaemon"])==true;
        if self.agy.calls.len()>=200{self.agy.calls.pop_front();}
        self.agy.calls.push_back(Command{step,hash:digest,schedule,daemon,title});
    }
}
