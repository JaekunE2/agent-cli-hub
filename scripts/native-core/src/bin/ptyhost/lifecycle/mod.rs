use crate::{gateway::Host,requests::{Reply,fail,ok},state::{Term,State,now}};
use serde_json::{Value as V,json};
use std::sync::Arc;
mod policy;
mod dedupe;
mod screen;
mod retry;
pub(crate) use retry::pending;
mod wake;
mod children;
mod restore;
mod checkpoint;
pub(crate) use wake::rolled_back;

fn changed()->Reply{fail(409,"터미널이 변경되었습니다. 목록을 다시 확인하세요.")}
fn snapshot(host:&Host,t:&Term)->V{
    let mut v=t.display();
    v["hostStarted"]=host.started.into();
    v["generation"]=t.generation.into();
    if let Some(wake)=&t.wake_id{v["wakeId"]=json!(wake)}
    v["revision"]=t.revision.into();
    v["retiring"]=t.hibernate.is_some().into();
    v
}
impl Host{
    pub fn lifecycle(&self,b:V)->Reply{
        let (Some(id),Some(op))=(b["id"].as_str(),b["op"].as_str())else{return changed()};
        if b["hostPid"]!=std::process::id(){return changed()}
        if op=="dedupe"{return dedupe::clean(self)}
        if op=="checkpoint"{return checkpoint::snapshot(self)}
        if op=="restore"{
            let Some(rows)=b["term"].as_array().filter(|v|v.len()<=128)else{return changed()};
            for t in rows{
                if let Some(id)=t["id"].as_str(){let _=restore::register(self,id,t);}
            }
            return ok(true)
        }
        if op=="wake-status"{return wake::confirm(self,id,&b["expected"])}
        if op=="inspect"{crate::approval::refresh(self,Some(id))}
        let meta={
            let Ok(s)=self.state.lock()else{return changed()};
            let Some(t)=s.terms.get(id)else{return fail(404,"터미널을 찾을 수 없습니다.")};
            if op=="send-trace"{return crate::chat::trace::get(t,&b["expected"])}
            let row=snapshot(self,t);
            if op=="inspect"{return (200,row)}
            if b["expected"]!=row||s.stopping{return changed()}
            t.meta.clone()
        };
        if op=="children"{
            return match children::list(&b["expected"]){
                Ok(rows)=>{
                    #[cfg(windows)]
                    let fresh=children::fresh_codex(&b["expected"])&&children::companion::startup(&b["expected"])==Some(true);
                    #[cfg(not(windows))]
                    let fresh=false;
                    (200,json!({"ok":true,"children":rows,"freshCodex":fresh}))
                },Err(e)=>fail(409,e)
            }
        }
        if op!="forget"&&crate::guard::allowed(id,&meta).is_none(){
            return fail(409,"작업 폴더가 변경되었습니다.")
        }
        if !matches!(op,"forget"|"wake"){
            if let Err(e)=screen::ready(self,id,&b){return fail(409,e)}
        }
        let Ok(mut s)=self.state.lock()else{return changed()};
        let Some(t)=s.terms.get(id)else{return changed()};
        if s.stopping||!Arc::ptr_eq(&meta,&t.meta)||b["expected"]!=snapshot(self,t){return changed()}
        if let Err(e)=policy::allow(&s,t,op,&b){return fail(409,e)}
        match op{
            "forget"=>self.control(&mut s,"/forget",id,V::Null),
            "wake"=>wake::resume(self,&mut s,id,&b["term"],b["explicit"]==true),
            "check"=>ok(true),
            "hibernate"|"discard"|"close"|"dormant"=>{
                let t=s.terms.get_mut(id).unwrap();
                let sid=if op=="hibernate"{t.meta["sessionId"].as_str().unwrap_or_default()}else{""};
                let sid=sid.to_owned();
                let shell=t.meta["agent"].is_null();
                self.retire(t,sid,shell)
            }
            _=>changed()
        }
    }
}
