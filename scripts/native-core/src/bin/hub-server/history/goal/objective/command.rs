use super::*;

fn parse(message:&str)->Option<(&'static str,Option<String>)>{
    let body=message.trim().strip_prefix("<codex_internal_context source=\"user_goal\">")?
        .strip_suffix("</codex_internal_context>")?.trim();
    if body.contains("</codex_internal_context>"){return None}
    let mut result=None;
    for line in body.lines(){
        let command=match line{
            "User cleared the goal."=>("cleared",None),
            "User set goal status: \"paused\"."=>("paused",None),
            "User set goal status: \"active\"."=>("active",None),
            _=>{
                let Some(value)=line.strip_prefix("User set the goal: ")else{continue};
                let v=serde_json::from_str::<String>(value).ok()?;
                if v.trim().is_empty(){return None}
                ("active",Some(v))
            }
        };
        if result.replace(command).is_some(){return None}
    }
    result
}
// Never copy the internal envelope or an unredacted objective into chat rows.
// The objective is displayed by sessionGoal with its own token and path filters.
pub(in crate::history) fn caption(raw:&str)->Option<String>{
    let (status,body)=parse(raw)?;
    Some(match status{
        "active" if body.is_some()=>"/goal",
        "active"=>"/goal resume",
        "paused"=>"/goal pause",
        "cleared"=>"/goal clear",
        _=>return None
    }.into())
}
impl Goal{
    pub(in crate::history::goal) fn command(&mut self,e:&V,message:&str){
        let Some((status,body))=parse(message)else{return};
        let Some(at)=time(e).filter(|t|*t>=self.changed)else{return};
        let content=&e["payload"]["content"];
        if e["type"]!="response_item"||!(content.is_string()||
            content.as_array().is_some_and(|a|a.len()==1&&a[0]["type"]=="input_text")){return}
        let previous=self.objective.text.clone();
        if !self.objective.update(at,status,body.as_deref()){return}
        // A standalone command may describe an objective. Only a verified current
        // turn can change the counter, and a separate goal marker must start it.
        if !self.turn_at.is_some_and(|t|t<=at)||self.turn.is_empty(){return}
        if status=="active"&&self.objective.text.is_empty(){return}
        if body.is_some()&&!previous.is_empty()&&previous!=self.objective.text{
            self.active=false;
            self.row=V::Null;
            self.round.clear();
            self.revision+=1;
        }
        self.state(status,at);
    }
}
