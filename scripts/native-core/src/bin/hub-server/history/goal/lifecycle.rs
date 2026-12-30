use super::*;
impl Goal{
    pub(super) fn begin(&mut self,at:i64){
        if self.tagged.turn!=self.turn{self.tagged.row=V::Null;}
        self.revision+=1;
        let r=&self.row;
        let mut times=r["roundTimes"].as_array().cloned().unwrap_or_default();
        if r["status"]=="unverified"{
            let ms=r["endedAt"].as_i64().unwrap_or(0)-r["startedAt"].as_i64().unwrap_or(0);
            if ms>0{times.push(json!(ms))}
        }
        if times.len()>7{times.remove(0);}
        self.calls.clear();
        self.round=self.turn.clone();
        self.changed=at;
        self.row=json!({"agent":"codex","channel":"goal","iteration":r["iteration"].as_u64().unwrap_or(0)+1,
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
        }else if matches!(status,"complete"|"paused"|"blocked"|"cleared"){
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
        self.row["message"]=json!("");
        if self.row["endedAt"].is_null(){self.row["endedAt"]=json!(at)}
        self.changed=at;
    }
    pub(super) fn end(&mut self,e:&V,status:&str){
        if let Some(t)=time(e).filter(|n|*n>=self.changed){self.finish(t,status,if status=="unverified"{"report"}else{""})}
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
