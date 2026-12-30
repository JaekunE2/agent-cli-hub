use super::*;
impl Run{
    pub(super) fn create(c:&Bridge,b:&V,model:&V,goal:String)->Result<Arc<Self>>{
        let id=secret()?[..16].to_string();
        let max=b["max_steps"].as_u64().unwrap_or(20).clamp(1,80);
        let timeout=b["timeout_s"].as_u64().unwrap_or(300).clamp(5,1800);
        let view=json!({"id":id,"device":c.d.id,"status":"running","goal":goal,"started":iso(),
            "timeout_s":timeout,"step":0,"max_steps":max,"log":[],"model_calls":0,"tokens":{"in":0,"out":0},
            "dry_run":b["dry_run"]==true,"backend":model["id"],"model":model["model"],"external":model["external"]});
        let r=Arc::new(Self{id,dev:c.d.id.clone(),stamp:c.d.stamp.clone(),remote:c.remote,at:Instant::now(),
            view:Mutex::new(view),stop:watch::channel(false).0,done:watch::channel(false).0,image:Mutex::new(None)});
        let mut list=RUNNING.lock().map_err(|_|IO)?;
        while list.len()>=RUNS{
            let i=list.iter().position(|x|*x.done.borrow()).ok_or(BUSY)?;
            list.remove(i);
        }
        list.push(r.clone());Ok(r)
    }
    pub(super) fn matches(&self,c:&Bridge)->bool{
        self.dev==c.d.id&&self.stamp==c.d.stamp&&(!c.remote||self.remote)
    }
    pub(super) fn read(&self,tail:usize)->V{
        let mut v=self.view.lock().unwrap().clone();
        if v["status"]=="running"{v["seconds"]=self.at.elapsed().as_secs().into()}
        let log=v["log"].as_array_mut().unwrap();
        log.drain(..log.len().saturating_sub(tail));
        v
    }
    pub(super) fn finish(&self,r:Result<(&str,String)>){
        let mut v=self.view.lock().unwrap();
        let (status,reason)=r.unwrap_or_else(|(code,msg)|(if matches!(code,Code::FORBIDDEN|Code::CONFLICT){"blocked"}else{"failed"},msg.into()));
        let key=if status=="done"{"answer"}else{"reason"};
        v["status"]=status.into();
        v["seconds"]=self.at.elapsed().as_secs().into();
        v[key]=clean(&reason,1000).into();
        v["ended"]=iso().into();
        drop(v);
        self.done.send_replace(true);
    }
}
