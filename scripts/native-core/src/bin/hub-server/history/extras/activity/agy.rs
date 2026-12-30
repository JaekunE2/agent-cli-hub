use super::*;
mod finish;
mod command;
use command::Command;
#[derive(Default,Clone)]
pub(super) struct Memory{calls:VecDeque<Command>,schedule:bool}
fn key(id:&str,sid:&str)->Option<String>{
    let n=id.strip_prefix(sid)?.strip_prefix("/task-")?;
    (!n.is_empty()&&n.len()<=18&&n.bytes().all(|c|c.is_ascii_digit())).then(||format!("agy-task:task-{n}"))
}
fn content(v:&V)->String{
    if let Some(s)=v.as_str(){return s.chars().take(48000).collect()}
    list(v).iter().take(10).filter_map(|r|r["text"].as_str().or_else(||r["content"].as_str()))
        .map(|s|s.chars().take(5000).collect::<String>()).collect::<Vec<_>>().join("\n")
}
impl Activity{
    pub(super) fn agy(&mut self,e:&V,ts:i64){
        for (i,item) in list(&e["tool_calls"]).iter().take(128).enumerate(){self.command(item,e,ts,i)}
        match text(&e["type"]){
            "TOOL_CALL"|"FUNCTION_CALL"=>self.command(e,e,ts,0),
            "TOOL_RESULT"|"FUNCTION_RESULT"|"INVOKE_SUBAGENT"=>self.finish(e,ts),
            "GENERIC" if e["status"]=="RUNNING"=>self.task(e,ts),
            "GENERIC"=>self.finish(e,ts),
            "SYSTEM_MESSAGE"=>self.system(&content(&e["content"]),ts),
            _=>{}
        }
    }
    fn task(&mut self,e:&V,ts:i64){
        let raw=content(&e["content"]);
        let Some(id)=raw.lines().find_map(|l|l.strip_prefix("Tool is running as a background task with task id: "))
            .and_then(|s|key(s.trim(),&self.session))else{return};
        if self.tasks.iter().any(|t|t["id"]==id){return}
        let cmd=raw.lines().find_map(|l|l.strip_prefix("Task Description: "));
        let (schedule,daemon,title)=self.agy.resolve(cmd,e["step_index"].as_u64());
        let label=if title.is_empty(){id.trim_start_matches("agy-task:")}else{title};
        if self.tasks.len()>=100{
            let at=self.tasks.iter().position(|t|t["status"]!="running").unwrap_or_default();
            self.tasks.remove(at);
        }
        self.tasks.push_back(json!({"id":id,"agent":"agy","name":label,"startedAt":ts,
            "tool":if schedule{"schedule"}else{"run_command"},"daemon":daemon,
            "status":"running","description":"","finishedAt":null}))
    }
}
