use super::*;
fn api(s:&str,name:&str)->bool{s==name||s.strip_suffix(name).is_some_and(|p|p.ends_with("__"))}
impl Turn{
    pub(in crate::history::work) fn command(&mut self,e:&V){
        let p=&e["payload"];
        if p["turn_id"].is_string()&&p["turn_id"]!=self.id{return}
        let id=text(&p["call_id"]);
        let at=&e["timestamp"];
        let parse=||checks::parse(&p["command"],&V::Null,&p["cwd"]);
        match text(&p["type"]){
            "function_call"=>{
                let name=text(&p["name"]);
                if !api(name,"exec_command")&&!api(name,"update_plan"){return}
                let copy=serde_json::from_str::<V>(text(&p["arguments"])).ok();
                let a=copy.as_ref().unwrap_or(&p["arguments"]);
                if api(name,"update_plan"){
                    let list=rows(&a["plan"]);
                    if !list.is_empty()&&list.iter().all(|r|matches!(text(&r["status"]),"in_progress"|"completed"|"pending")){
                        self.dirty=true;
                        self.plan=json!({"total":list.len(),"done":list.iter().filter(|r|r["status"]=="completed").count()})
                    }
                }else if let Some(c)=checks::parse(a.get("cmd").unwrap_or(&a["command"]),at,a.get("workdir").unwrap_or(&a["cwd"])){
                    self.remember(id,Action::Check(c))
                }
            }
            "exec_command_begin"=>{
                if let Some((_,Action::Check(c)))=self.calls.iter_mut().find(|(key,_)|id==key){c.begin(at)}
                else if let Some(mut c)=parse(){c.begin(at);self.remember(id,Action::Check(c))}
            }
            "item_completed" if p["item"]["type"]=="CommandExecution"=>self.completed(&p["item"],at),
            "exec_command_end"|"function_call_output"=>{
                let c=if let Some(Action::Check(c))=self.take(id){c}
                    else if p["type"]=="exec_command_end"{let Some(c)=parse()else{return};c}
                    else{return};
                self.ended(p,c,at)
            }
            _=>()
        }
    }
}
mod ended;
