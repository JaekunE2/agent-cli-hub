use super::*;
impl Goal{
    pub(super) fn begin(&mut self,at:i64){
        if self.tagged.turn!=self.turn{self.tagged.row=V::Null;}
        self.revision+=1;
        let r=&self.row;
        let carry=r["status"]=="unverified"
            ||(r["status"]=="stopped"&&!matches!(r["reason"].as_str(),Some("complete"|"cleared")));
        let mut times=if carry{r["roundTimes"].as_array().cloned().unwrap_or_default()}else{Vec::new()};
        if carry{
            let ms=r["endedAt"].as_i64().unwrap_or(0)-r["startedAt"].as_i64().unwrap_or(0);
            if ms>0{times.push(json!(ms))}
        }
        if times.len()>7{times.remove(0);}
        let iteration=if carry{r["iteration"].as_u64().unwrap_or(0)+1}else{1};
        self.calls.clear();
        self.round=self.turn.clone();
        self.changed=at;
        self.row=json!({"agent":"codex","channel":"goal","iteration":iteration,
            "status":"running","startedAt":at,"percent":null,"history":[],"message":"Codex 목표 작업 진행 중",
            "roundTimes":times,"toolCountsVersion":2});
    }
    pub(super) fn state(&mut self,status:&str,at:i64){
        if status=="active"{
            if !self.active{
                if matches!(self.row["reason"].as_str(),Some("paused"|"blocked")){
                    self.revision+=1;
                    self.row["status"]=json!("unverified");
                    self.row["reason"]=json!("report");
                }else{
                    self.row=V::Null;
                    self.round.clear()
                }
            }
            self.active=true;
        }else if matches!(status,"complete"|"paused"|"blocked"|"failed"|"cleared"){
            self.active=false;
            if !self.row.is_null()&&self.row["status"]!="done"{
                self.finish(at,if status=="complete"{"done"}else{"stopped"},status)
            }
        }else{return}
        self.changed=at;
    }
    fn finish(&mut self,at:i64,status:&str,reason:&str){
        self.revision+=1;
        self.row["status"]=json!(status);
        if matches!(reason,"paused"|"blocked"|"report"){
            self.row["reason"]=json!(reason)
        }else if let Some(row)=self.row.as_object_mut(){row.remove("reason");}
        if self.row["message"].as_str()==Some("Codex 목표 작업 진행 중"){
            self.row["message"]=json!("");
        }
        if self.row["endedAt"].is_null(){self.row["endedAt"]=json!(at)}
        self.changed=at;
    }
    pub(super) fn end(&mut self,e:&V,status:&str){
        if let Some(t)=time(e).filter(|n|*n>=self.changed){
            if let Some(msg)=e["payload"]["last_agent_message"].as_str().and_then(summary_line){
                self.row["message"]=json!(msg);
            }
            self.finish(t,status,if status=="unverified"{"report"}else{""})
        }
    }
    pub fn revision(&self)->u64{self.revision}
    pub fn view(&self,id:&str)->Option<V>{
        if !self.tagged.row.is_null(){
            let mut row=self.tagged.row.clone();
            if self.tagged.turn==self.round&&self.row["iteration"].is_u64(){
                row["changedAt"]=json!(self.changed);
                row["iteration"]=self.row["iteration"].clone();
                row["roundTimes"]=self.row["roundTimes"].clone();
                if self.active&&self.row["status"]=="unverified"&&
                    matches!(row["status"].as_str(),Some("no-report"|"unverified")){
                    row["continuing"]=json!(true)
                }
                if matches!(self.row["reason"].as_str(),Some("paused"|"blocked"))||self.row["status"]=="done"{
                    for key in ["status","reason","endedAt"]{row[key]=self.row[key].clone()}
                }
            }
            return Some(row)
        }
        if self.row.is_null()||self.row["endedAt"].is_null()&&self.turn!=self.round{return None}
        let mut row=self.row.clone();
        let hash=crate::schedule::storage::digest(format!("{id}:goal:{}",self.round).as_bytes());
        row["requestId"]=json!(&hash[..24]);
        row["continuing"]=json!(self.active&&row["status"]=="unverified");
        row["changedAt"]=json!(self.changed);
        Some(row)
    }
}

#[cfg(test)]
mod tests{
    use super::*;
    fn ts(sec:i64)->String{format!("2026-01-01T00:00:{sec:02}Z")}
    #[test]
    fn goal_iteration_resets_for_done_cleared_and_new_goal(){
        let mut g=Goal::default();
        // Round 1 -> unverified -> Round 2 carries iteration & roundTimes
        g.observe(&json!({"type":"event_msg","timestamp":ts(1),"payload":{"type":"thread_goal_updated","goal":{"status":"active","objective":"Goal A"}}}),None);
        g.observe(&json!({"type":"event_msg","timestamp":ts(2),"payload":{"type":"task_started","turn_id":"t1"}}),None);
        g.begin(2000);
        assert_eq!(g.row["iteration"],1);
        g.observe(&json!({"type":"response_item","timestamp":ts(5),"payload":{"type":"message","role":"assistant"}}),Some("첫 작업 요약"));
        assert_eq!(g.row["message"],"첫 작업 요약");
        g.end(&json!({"timestamp":ts(6),"payload":{}}),"unverified");
        assert_eq!(g.row["message"],"첫 작업 요약");
        g.observe(&json!({"type":"event_msg","timestamp":ts(7),"payload":{"type":"task_started","turn_id":"t2"}}),None);
        g.begin(7000);
        assert_eq!(g.row["iteration"],2);
        assert_eq!(g.row["roundTimes"].as_array().unwrap().len(),1);

        // Complete (done) -> new goal resets iteration to 1
        g.observe(&json!({"type":"event_msg","timestamp":ts(8),"payload":{"type":"thread_goal_updated","goal":{"status":"complete","objective":"Goal A"}}}),None);
        assert_eq!(g.row["status"],"done");
        g.observe(&json!({"type":"event_msg","timestamp":ts(9),"payload":{"type":"thread_goal_updated","goal":{"status":"active","objective":"Goal B"}}}),None);
        g.observe(&json!({"type":"event_msg","timestamp":ts(10),"payload":{"type":"task_started","turn_id":"t3"}}),None);
        g.begin(10000);
        assert_eq!(g.row["iteration"],1);
        assert_eq!(g.row["roundTimes"].as_array().unwrap().len(),0);

        // Cleared -> new goal resets iteration to 1
        g.observe(&json!({"type":"event_msg","timestamp":ts(11),"payload":{"type":"thread_goal_cleared"}}),None);
        assert_eq!(g.row["status"],"stopped");
        g.observe(&json!({"type":"event_msg","timestamp":ts(12),"payload":{"type":"thread_goal_updated","goal":{"status":"active","objective":"Goal C"}}}),None);
        g.observe(&json!({"type":"event_msg","timestamp":ts(13),"payload":{"type":"task_started","turn_id":"t4"}}),None);
        g.begin(13000);
        assert_eq!(g.row["iteration"],1);
        assert_eq!(g.row["roundTimes"].as_array().unwrap().len(),0);

        // Replacing active goal objective directly resets iteration to 1
        g.observe(&json!({"type":"event_msg","timestamp":ts(14),"payload":{"type":"thread_goal_updated","goal":{"status":"active","objective":"Goal D"}}}),None);
        g.observe(&json!({"type":"event_msg","timestamp":ts(15),"payload":{"type":"task_started","turn_id":"t5"}}),None);
        g.begin(15000);
        assert_eq!(g.row["iteration"],1);
        assert_eq!(g.row["roundTimes"].as_array().unwrap().len(),0);
    }
}
