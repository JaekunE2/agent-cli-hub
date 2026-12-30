use crate::{gateway::Host,state::{Term,now},requests::Reply,guard,read};
use serde_json::{json,Value as V};
use std::sync::Arc;
mod input;
mod proof;
mod echo;
mod prompt;
pub(crate) mod project;
mod ready;
mod queue;
mod watch;
mod scope;
mod smart;
pub(crate) mod trace;

pub(crate) fn scheduled(host:&Host,t:&mut Term,prompt:String,run:&str)->Reply{
    queue::push(host,t,&json!({"_queueId":format!("schedule-{run}"),"text":prompt}))
}
pub(crate) fn project(host:&Host,t:&mut Term,prompt:V,run:&str)->Reply{
    queue::push(host,t,&json!({"_queueId":format!("project-{run}"),"text":prompt}))
}
fn fail(code:&str,msg:&str)->Reply{
    (409,json!({"ok":false,"error":msg,"code":code,"delivery":"not-sent"}))
}
fn stale()->Reply{fail("TERMINAL_CHANGED","터미널 상태가 바뀌었습니다. 다시 확인하세요.")}
fn changed()->Reply{fail("QUEUE_CHANGED","대기열이 바뀌었습니다. 다시 확인하세요.")}
fn scalar(v:&V)->Option<String>{v.as_str().map(String::from).or_else(||v.as_u64().map(|n|n.to_string()))}
impl Host{
    fn chat_inner(&self,mut packet:V,trace:&mut trace::Attempt)->Reply{
        let Some(body)=packet.get_mut("request")else{return changed()};
        let b=&mut body.take();
        let op=packet["op"].as_str().unwrap_or("");
        if op=="probe-compact"{return proof::probe(self,b)}
        let field=match op{"list"=>"term","change"=>"termId","send"|"drain"|"probe"|"smart-resume"=>"id",_=>return changed()};
        let Some(id)=scalar(&b[field])else{return stale()};
        let (meta,generation,started)={
            let Ok(state)=self.state.lock()else{return stale()};
            let Some(t)=state.terms.get(&id)else{return scope::gone()};
            if let Err(err)=scope::check(t,b,op){return err}
            if op=="send"{trace.found(t,b)}
            if op=="list"{return queue::view(t)}
            if op=="probe"{
                return queue::probe(t,&b["_queueId"])
            }
            (t.meta.clone(),t.generation,t.started)
        };
        let gate=match project::Gate::new(&meta,&id,started,op,b){
            Ok(v)=>v,Err(e)=>return e
        };
        prompt::select(&meta,b);
        let source=match op{
            "drain"=>&meta["queuedChat"][0],
            "change" if b["action"]=="send-now"=>meta["queuedChat"].as_array().and_then(|v|v.iter()
                .find(|row|row["id"]==b["id"])).unwrap_or(&V::Null),
            _=>&*b,
        };
        let mut screen=ready::read(self,&id,source);
        if guard::allowed(&id,&meta).is_none(){
            return fail("WORKSPACE_CHANGED","작업 폴더 연결을 확인하세요.")
        }
        trace.workspace();
        let Ok(mut s)=self.state.lock()else{return stale()};
        if s.stopping{return stale()}
        let Some(t)=s.terms.get(&id)else{return scope::gone()};
        if !Arc::ptr_eq(&t.meta,&meta)||generation!=t.generation{return stale()}
        drop(meta);
        if let Err(err)=scope::check(t,b,op){return err}
        if op=="smart-resume"&&s.terms.values().any(|p|p.id!=id&&p.agent()=="agy"&&
            p.exited.is_none()&&p.meta["sessionId"]==t.meta["sessionId"]){return stale()}
        if scope::duplicate(t,&s){return fail("TERMINAL_CHANGED","같은 대화의 실행 터미널을 확인하세요.")}
        let wait=match gate.check(&s,t,op,b){Ok(v)=>v,Err(e)=>return e};
        let crate::state::State{terms,probes,..}=&mut *s;
        let t=terms.get_mut(&id).unwrap();
        if op=="send"&&t.meta["pendingSmart"]==true&&t.meta["sessionId"].is_null(){
            b["_suffix"]=b["_freshSuffix"].take()
        }
        screen.verify(t);
        let before=t.prompt.input_seq;
        let result=if op=="smart-resume"{smart::resume(t,b,&screen)}
            else{project::deliver(self,t,b,op,&screen,wait)};
        if result.0==200{
            if before!=t.prompt.input_seq{smart::watch(self,t)}
            if op=="send"&&b["deliveryId"].is_string(){
                if result.1["queued"]!=true{queue::direct(t,b)}
                if let Some(key)=b["_queueId"].as_str(){
                    proof::remember(t,b,key);
                    t.chat_receipts.push_front((key.into(),result.1.clone()));
                    t.chat_receipts.truncate(128);
                }
            }
            crate::launch::bind::publish(t,probes);
            self.overview.send_replace(());
        }
        result
    }
}
