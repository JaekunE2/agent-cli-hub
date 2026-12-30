use super::*;
pub(super) struct Queue{path:PathBuf,bytes:Option<Vec<u8>>,pub rows:Vec<Value>}
impl Queue{
    pub fn load(c:&Config)->Result<Self,String>{
        let path=c.data.join("wiki-jobs.json");
        let bytes=files::read(&path,8<<20)?;
        let rows:Vec<Value>=serde_json::from_slice(bytes.as_deref().unwrap_or(b"[]")).map_err(|_|BAD)?;
        if rows.iter().any(|r|!r.is_object()){return Err(BAD.into())}
        Ok(Self{path,bytes,rows})
    }
    pub fn view(&self,c:&Config)->Value{
        let mut jobs=vec![];
        for r in self.rows.iter().filter(|r|r["binding"]==c.binding){
            jobs.push(json!({"id":r["id"],"key":r["key"],"state":r["state"],"status":r["status"],
                "agent":r["agent"],"cancelled":r["cancelled"]==true}))
        }
        Value::Array(jobs)
    }
    pub fn save(&mut self)->Result<(),String>{
        let mut remove=self.rows.iter().filter(|r|matches!(r["state"].as_str(),Some("done"|"cancelled"|"failed")))
            .count().saturating_sub(100);
        self.rows.retain(|r|{
            if remove>0&&matches!(r["state"].as_str(),Some("done"|"cancelled"|"failed")){remove-=1;false}else{true}
        });
        let next=serde_json::to_vec(&self.rows).map_err(|_|BAD)?;
        if next.len()>8<<20{return Err(BAD.into())}
        files::ensure(self.path.parent().ok_or(BAD)?)?;
        if let Some(old)=&self.bytes{
            if *old==next{return Ok(())}
            files::edit(&self.path,&next,old)
        }else{files::create(&self.path,&next)}
    }
    pub fn add(&mut self,c:&Config,source:&Value,agent:&Value)->Result<(),String>{
        if self.rows.iter().any(|r|r["binding"]==c.binding&&r["id"]==source["id"]&&r["hash"]==source["hash"]&&active(r)){
            return Ok(())
        }
        let key=crate::schedule_write::new_uuid().map_err(|_|BAD)?;
        self.rows.push(json!({"key":key,"binding":c.binding,"id":source["id"],"hash":source["hash"],
            "agent":agent,"state":"queued","status":"대기 중"}));
        Ok(())
    }
}
