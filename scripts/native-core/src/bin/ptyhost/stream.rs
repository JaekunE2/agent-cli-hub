use crate::{gateway::Host,state::Term,requests::{fail,Reply,ok},guard};
use serde_json::{Value as V,json};
use std::sync::Arc;
mod receipts;
pub use receipts::Recent;
fn conflict(code:&str)->Reply{(409,json!({"ok":false,"code":code,"error":code}))}
fn id(v:&V)->Option<String>{
    v.as_str().map(String::from).or_else(||v.as_u64().map(|n|n.to_string()))
}
fn check(t:&Term,b:&V,write:bool)->Option<Reply>{
    if write&&t.exited.is_some(){return Some(fail(404,"Terminal exited"))}
    if write||b.get("expectedStartedAt").is_some()||b.get("inputId").is_some(){
        if id(&b["expectedStartedAt"])!=Some(t.started.to_string()){return Some(conflict("TERMINAL_CHANGED"))}
    }
    if let Some(sid)=b.get("expectedSessionId"){
        if sid.as_str().is_none_or(str::is_empty)||*sid!=t.meta["sessionId"]{return Some(conflict("SESSION_CHANGED"))}
    }
    None
}
impl Host{
    pub fn stream(&self,b:V,write:bool)->Reply{
        let Some(id)=id(&b["id"])else{return fail(400,"Invalid terminal")};
        let gone=||fail(404,"no such terminal");
        let (meta,generation,order)={
            let Ok(s)=self.state.lock()else{return gone()};
            let Some(t)=s.terms.get(&id)else{return gone()};
            if let Some(e)=check(t,&b,write){return e}
            if !write{return receipts::read(self,t,&b)}
            (t.meta.clone(),t.generation,t.input_order.clone())
        };
        let _turn=order.blocking_lock();
        let request=match receipts::request(&b){Ok(v)=>v,Err(e)=>return e};
        let allowed=guard::allowed(&id,&meta).is_some();
        let Ok(mut s)=self.state.lock()else{return gone()};
        if s.stopping{return conflict("INPUT_FAILED")}
        let Some(t)=s.terms.get_mut(&id)else{return gone()};
        if t.generation!=generation{return conflict("TERMINAL_CHANGED")}
        if let Some(e)=check(t,&b,true){return e}
        if let Some(reply)=receipts::replay(t,&request){return reply}
        if !allowed||!Arc::ptr_eq(&meta,&t.meta){return conflict("INPUT_FAILED")}
        if let Some(expected)=b.get("expectedApp"){
            let current=t.display();
            if current["appReady"]!=true||["id","pid","startedAt","lastInputAt","appId","sessionId","agent","cwd"]
                .iter().any(|k|expected[*k]!=current[*k]){return conflict("APP_SESSION_CHANGED")}
        }
        let path=if b.get("data").is_some(){"/write"}else{"/resize"};
        let (code,result)=self.control(&mut s,path,&id,b);
        receipts::record(s.terms.get_mut(&id).unwrap(),request,code==200&&result["ok"]==true)
    }
}
