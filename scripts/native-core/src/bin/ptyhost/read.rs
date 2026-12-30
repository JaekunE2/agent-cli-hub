use crate::{gateway::Host,gateway_http::Params,state::Term,vt};
use axum::{extract::{State,Query},http::StatusCode,Json};
use serde_json::{Value,json};
type Reply=(StatusCode,Json<Value>);
pub(crate) mod idle;
#[derive(Default)]
pub struct Cache{
    touched:u64,
    pub(super) parser:Option<vt100::Parser>,end:u64,pub(super) lines:Vec<String>,size:(u16,u16),history:usize,
}
fn error(code:&str)->Reply{
    let status=if code=="no such terminal"{StatusCode::NOT_FOUND}else{StatusCode::CONFLICT};
    (status,Json(json!({"ok":false,"code":code,"error":code})))
}
fn bound(t:&Term,q:&Params)->Result<(),&'static str>{
    if q.get("expectedStartedAt").is_some_and(|v|v!=&t.started.to_string()){
        return Err("TERMINAL_CHANGED")
    }
    let sid=t.meta["hibernation"]["sessionId"].as_str().or(t.meta["sessionId"].as_str());
    if q.get("expectedSessionId").is_some_and(|v|v.is_empty()||Some(v.as_str())!=sid){
        return Err("SESSION_CHANGED")
    }
    Ok(())
}
pub async fn screen(State(h):State<Host>,Query(q):Query<Params>)->Reply{
    match tokio::task::spawn_blocking(move||read(h,q)).await{
        Ok(Ok(data))=>(StatusCode::OK,Json(data)),
        Ok(Err(code))=>error(code),
        Err(_)=>error("READ_FAILED")
    }
}
fn read(h:Host,q:Params)->Result<Value,&'static str>{
    let id=q.get("id").ok_or("no such terminal")?;
    let n=q.get("lines").and_then(|s|s.parse::<usize>().ok()).unwrap_or(60).min(1000);
    let scope=if let Some(pid)=q.get("expectedConsolePid"){
        let meta={
            let s=h.state.lock().map_err(|_|"READ_FAILED")?;
            let t=s.terms.get(id).ok_or("TERMINAL_CHANGED")?;
            if t.pid==0||pid!=&t.pid.to_string()||t.exited.is_some()||t.hibernate.is_some()||
                !t.meta["remoteRun"].is_null()||t.meta["operator"]==true{return Err("SESSION_CHANGED")}
            bound(t,&q)?;
            t.meta.clone()
        };
        crate::guard::allowed(id,&meta).ok_or("WORKSPACE_CHANGED")?;
        Some(meta)
    }else{None};
    with_screen(&h,id,n,|t|{
        if scope.as_ref().is_some_and(|m|t.exited.is_some()||!std::sync::Arc::ptr_eq(m,&t.meta)){
            return Err("TERMINAL_CHANGED")
        }
        bound(t,&q)?;
        Ok((t.display(),t.agent().to_owned()))
    },|c,(mut data,agent),u|{
        c.fill(&mut data,&agent,&q,u.at);
        data
    })
}
pub fn with_screen<T,R>(h:&Host,id:&str,n:usize,check:impl Fn(&Term)->Result<T,&'static str>,
    finish:impl FnOnce(&Cache,T,&vt::Update)->R)->Result<R,&'static str>{
    let lookup=||h.state.lock().map_err(|_|"READ_FAILED");
    let cache=lookup()?.terms.get(id).ok_or("no such terminal")?.screen.clone();
    let mut c=cache.lock().map_err(|_|"READ_FAILED")?;
    c.touched=crate::state::now();
    let (u,generation)={
        let state=lookup()?;
        let t=state.terms.get(id).ok_or("TERMINAL_CHANGED")?;
        if !std::sync::Arc::ptr_eq(&cache,&t.screen){return Err("TERMINAL_CHANGED")}
        check(t)?;
        (t.update(c.end).ok_or("INVALID_SIZE")?,t.generation)
    };
    let size=(u.cols.get(),u.rows.get());
    if size!=c.size||u.end!=c.end||c.history<n{
        c.lines=vt::parse(&mut c.parser,&u,n);
        c.history=n;
        c.size=size;
        c.end=u.end;
    }
    let state=lookup()?;
    let t=state.terms.get(id).filter(|t|t.generation==generation).ok_or("TERMINAL_CHANGED")?;
    let fields=check(t)?;
    drop(state);
    Ok(finish(&c,fields,&u))
}
