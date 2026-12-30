use super::*;
fn tag<'a>(body:&'a str,key:&str)->Option<&'a str>{
    let (_,rest)=body.split_once(&format!("<{key}>"))?;
    rest.split_once(&format!("</{key}>")).map(|p|p.0)
}
impl Activity{
    pub(super) fn claude(&mut self,e:&V,ts:i64){
        let data=&e["message"]["content"];
        for b in list(data){
            match text(&b["type"]){
                "tool_use"=>self.call("claude",b,ts),
                "tool_result"=>{
                    if e["toolUseResult"].is_object(){
                        self.finish(&json!({"tool_use_id":b["tool_use_id"],"is_error":b["is_error"],
                            "result":e["toolUseResult"]}),ts)
                    }else{self.finish(b,ts)}
                }
                _=>{}
            }
        }
        if self.tasks.is_empty(){return}
        if e["message"]["role"]!="user"&&e["type"]!="user"{return}
        let body=crate::history::parse::content(data);
        let (Some(id),Some(state))=(tag(&body,"task-id"),tag(&body,"status"))else{return};
        if !matches!(state,"completed"|"stopped"|"killed"|"failed"){return}
        if let Some(t)=self.tasks.iter_mut().rev().find(|t|t["_child"]==id&&t["status"]=="running"){
            t["status"]=json!(if state=="completed"{"done"}else{"stopped"});
            t["finishedAt"]=ts.into();
            if let Some(msg)=tag(&body,"summary"){t["lastMessage"]=json!(msg.chars().take(6000).collect::<String>())}
        }
    }
}
