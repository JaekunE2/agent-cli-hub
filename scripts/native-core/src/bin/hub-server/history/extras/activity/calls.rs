use super::*;
mod result;
mod spawn;
pub(super) fn field<'a>(v:&'a V,names:&str)->&'a str{
    names.split(' ').find_map(|k|v[k].as_str().filter(|s|!s.is_empty())).unwrap_or("")
}
pub(super) fn decode(v:&V)->V{
    match v.as_str(){
        Some(raw) if raw.len()<64000=>serde_json::from_str(raw).unwrap_or(V::Null),
        None=>v.clone(),_=>V::Null
    }
}
impl Activity{
    pub(super) fn call(&mut self,agent:&str,p:&V,ts:i64){
        let name=field(p,"name tool_name").split("__").last().unwrap_or("").rsplit('.').next().unwrap_or("");
        if name.is_empty()||name.len()>80{return}
        let id=field(p,"call_id tool_use_id id tool_call_id");
        if id.len()>200||!id.bytes().all(|b|b.is_ascii_alphanumeric()||b"._-:".contains(&b)){return}
        if self.tools.len()>=250{self.tools.pop_front();}
        self.tools.push_back(json!({"tool":name,"ts":ts,"call":id,"status":if id.is_empty(){"done"}else{"start"}}));
        if agent=="codex"&&!id.is_empty()&&matches!(name,"send_input"|"close_agent"|"wait_agent"|"wait"){
            self.follow(id,name,p.get("arguments").unwrap_or(&p["input"]));
            return
        }
        if id.is_empty()||!matches!(name.to_ascii_lowercase().as_str(),"agent"|"task"|"spawn_agent"|"invoke_subagent"|"swarm"){return}
        let input=decode(p.get("arguments").or_else(||p.get("args")).unwrap_or(&p["input"]));
        self.spawn(&input,agent,name,id,ts);
        if !p["result"].is_null(){self.finish(p,ts)}
    }
    pub(super) fn finish(&mut self,p:&V,ts:i64){
        let id=field(p,"call_id tool_use_id id tool_call_id");
        if id.is_empty(){return}
        let failed=p["is_error"]==true;
        if let Some(tool)=self.tools.iter_mut().rev().find(|r|r["call"]==id){
            tool["status"]=json!(if failed{"error"}else{"done"});tool["ts"]=json!(ts);
        }
        if self.observed(id,p,ts){return}
        let Some(t)=self.tasks.iter_mut().rev().find(|r|r["id"]==id)else{return};
        result::complete(t,p,ts,&self.session);
    }
}
