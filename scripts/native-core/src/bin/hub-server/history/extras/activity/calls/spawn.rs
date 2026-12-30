use super::*;
fn clean(v:&str,n:usize)->String{
    let v=v.trim();
    if v.starts_with("gAAAAA")&&v.len()>50{return String::new()}
    let v=if v.starts_with('"'){serde_json::from_str::<String>(v).ok()}else{None}.unwrap_or_else(||v.to_owned());
    crate::redaction::clean(&v,"").chars().take(n).collect()
}
impl Activity{
    pub(super) fn spawn(&mut self,input:&V,agent:&str,name:&str,id:&str,ts:i64){
        let title=clean(field(input,"name task_name subagent_type agent_type TypeName"),100);
        if name.eq_ignore_ascii_case("swarm"){
            let action=clean(text(&input["action"]),32);
            if action.eq_ignore_ascii_case("kill"){
                for r in &mut self.tasks{
                    if text(&r["tool"]).eq_ignore_ascii_case("swarm")&&(title.is_empty()||r["name"]==title)&&r["status"]=="running"{
                        r["status"]="stopped".into();
                        r["finishedAt"]=ts.into()
                    }
                }
            }
            if !action.eq_ignore_ascii_case("add"){return}
        }
        if self.tasks.iter().any(|t|t["id"]==id){return}
        if self.tasks.len()>=100{
            let at=self.tasks.iter().position(|t|t["status"]!="running").unwrap_or_default();
            self.tasks.remove(at);
        }
        let description=clean(field(input,"description toolSummary Role task message prompt"),200);
        let prompt=clean(field(input,"message prompt Prompt brief task description"),4000);
        let label=if title.is_empty(){name}else{&title};
        self.tasks.push_back(json!({"id":id,"agent":agent,"tool":name,"status":"running","startedAt":ts,
            "name":label,"description":description,"prompt":prompt,"finishedAt":null}));
    }
}
