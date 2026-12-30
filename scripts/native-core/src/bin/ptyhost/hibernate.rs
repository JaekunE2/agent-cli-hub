use crate::{gateway::Host,state::Term,requests::{Reply,fail,ok}};
use serde_json::Value;
use std::{thread,time::Duration};

impl Host{
    pub fn hibernate(&self,t:&mut Term,b:Value)->Reply{
        let sid=b["sessionId"].as_str().unwrap_or("");
        if t.process.is_none()||t.hibernate.is_some()||b["startedAt"]!=t.started
            ||b["pid"]!=t.pid||b["revision"]!=t.revision||sid.is_empty()
            ||!sid.bytes().all(|v|v.is_ascii_alphanumeric()||v==b'-'||v==b'_'){
            return fail(409,"Terminal changed before hibernation.")
        }
        self.retire(t,sid.to_owned(),false)
    }
    pub(crate) fn retire(&self,t:&mut Term,sid:String,shell:bool)->Reply{
        if !t.write(if shell{"exit"}else{"/exit"}){return fail(409,"Terminal input closed or busy")}
        t.revision+=1;
        let request=(sid,t.revision);
        t.hibernate=Some(request.clone());
        let (host,id,generation,meta)=(self.clone(),t.id.clone(),t.generation,t.meta.clone());
        let retry=t.agent()=="codex"&&!request.0.is_empty();
        thread::spawn(move ||{
            for delay in [350,2650,3000]{
                thread::sleep(Duration::from_millis(delay));
                if delay==2650{
                    if retry{crate::lifecycle::pending(&host,&id,generation,&request,&meta)}
                    continue
                }
                let Ok(mut s)=host.state.lock() else{return};
                let Some(t)=s.terms.get_mut(&id) else{return};
                if t.generation!=generation||t.hibernate.as_ref()!=Some(&request){return}
                if delay==3000||!std::sync::Arc::ptr_eq(&t.meta,&meta)||!t.write("\r"){t.hibernate=None;return}
            }
        });
        ok(true)
    }
}
