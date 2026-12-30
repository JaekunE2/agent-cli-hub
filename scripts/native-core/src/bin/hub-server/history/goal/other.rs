use super::*;
impl Goal{
    pub fn transcript(&mut self,agent:&str,e:&V,role:&str,raw:&str,ts:&V){
        let at=ts.as_str().and_then(|v|chrono::DateTime::parse_from_rfc3339(v).ok()).map(|t|t.timestamp_millis())
            .or_else(||ts.as_i64());
        let Some(at)=at.filter(|n|*n>=self.changed)else{return};
        self.agy_report=None;self.agy_reply=None;
        let t=&mut self.tagged;
        if role=="user"{
            if let Some(id)=super::super::clean::request(raw){
                if t.start(id,agent,at,""){self.bump(at)}
            }else if !raw.trim().is_empty()&&t.row["status"]=="running"{
                t.finish(at,&V::Null);self.bump(at);
            }
            return
        }
        if role!="assistant"||t.row["status"]!="running"{return}
        let mut changed=t.report(raw,at);
        let calls=if agent=="agy"{&e["tool_calls"]}else{&e["message"]["content"]};
        let mut busy=false;
        for call in calls.as_array().into_iter().flatten().filter(|c|agent=="agy"||c["type"]=="tool_use"){
            busy=true;
            if agent=="agy"&&call["name"]=="finish"{continue}
            if t.tool(call,at){changed=true}
        }
        if agent=="agy"&&!busy&&changed&&!t.has_candidate()&&e["source"]=="MODEL"&&
            e["status"]=="DONE"&&e["tool_calls"].as_array().is_none_or(Vec::is_empty)&&
            raw.trim().lines().count()==1&&raw.trim().starts_with("[[HUB_PROGRESS|")&&
            super::super::clean::message("assistant",raw).is_none(){
            self.agy_report=Some(at)
        }
        if agent=="agy"&&!busy&&e["status"]=="DONE"&&e["source"]=="MODEL"&&
            super::super::clean::message("assistant",raw).is_some(){self.agy_reply=Some(at)}
        let stop=if agent=="agy"{e["status"]=="DONE"&&t.has_candidate()}else{
            matches!(e["message"]["stop_reason"].as_str(),Some("end_turn"|"stop_sequence"))};
        if !busy&&stop&&super::super::clean::message("assistant",raw).is_some(){
            t.finish(at,&json!({"last_agent_message":raw}));changed=true;
        }
        if changed{self.bump(at)}
    }
    pub(in crate::history) fn agy_finish(&mut self,reason:&str,ts:&V){
        if self.tagged.row["status"]!="running"||self.tagged.row["agent"]!="agy"{return}
        let at=ts.as_str().and_then(|v|chrono::DateTime::parse_from_rfc3339(v).ok())
            .map(|v|v.timestamp_millis()).or_else(||ts.as_i64());
        if let Some(at)=at.filter(|n|*n>=self.changed){
            self.agy_report=None;self.agy_reply=None;
            self.tagged.report(reason,at);
            self.tagged.finish(at,&json!({"last_agent_message":reason}));
            self.bump(at)
        }
    }
    fn bump(&mut self,at:i64){
        self.changed=at;self.revision+=1;
        self.tagged.row["changedAt"]=json!(at);
    }
    pub fn earlier(&self)->&VecDeque<V>{&self.tagged.recent}
}
