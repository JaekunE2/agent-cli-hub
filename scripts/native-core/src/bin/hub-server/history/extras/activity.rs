use super::*;
use std::collections::VecDeque;
mod calls;
mod codex;
mod claude;
mod agy;
mod output;
#[derive(Default,Clone)]
pub(in crate::history) struct Activity{
    session:String,
    follow:VecDeque<codex::Follow>,
    agy:agy::Memory,
    pub(super) tools:VecDeque<V>,
    pub(super) tasks:VecDeque<V>,
}
impl Activity{
    pub(in crate::history) fn for_session(sid:&str)->Box<Self>{
        Box::new(Self{session:sid.into(),..Default::default()})
    }
    pub(in crate::history) fn observe(&mut self,agent:&str,e:&V){
        let ts=||chrono::DateTime::parse_from_rfc3339(text(e.get("timestamp").unwrap_or(&e["created_at"])))
            .map_or(0,|t|t.timestamp_millis());
        if agent=="codex"{
            let p=&e["payload"];
            if e["type"]=="event_msg"{
                let item=&p["item"];
                if item["type"]=="SubAgentActivity"{
                    self.item(item,ts());
                }else if p["type"]=="turn_aborted"{
                    for r in &mut self.tools{
                        if r["status"]=="start"{r["status"]=json!("error");r["ts"]=json!(ts())}
                    }
                    for t in &mut self.tasks{
                        if t["status"]=="running"{t["status"]=json!("stopped");t["finishedAt"]=json!(ts())}
                    }
                }
            }else if e["type"]=="response_item"{
                match text(&p["type"]){
                    "agent_message"=>self.answer(p,ts()),
                    "function_call"|"custom_tool_call"=>self.call(agent,p,ts()),
                    "function_call_output"|"custom_tool_call_output"=>self.finish(p,ts()),
                    _=>{}
                }
            }
        }else if agent=="agy"{
            self.agy(e,ts())
        }else if e["isSidechain"]!=true{
            self.claude(e,ts())
        }
    }
}
