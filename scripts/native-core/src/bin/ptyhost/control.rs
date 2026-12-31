use crate::{gateway::Host,state::{State,now},pty,requests::{Reply,fail,ok}};
use serde_json::{Value,json};
mod report;
impl Host{
    pub fn control(&self,s:&mut State,path:&str,id:&str,b:Value)->Reply{
        let Some(t)=s.terms.get_mut(id) else{
            return if path=="/hibernate"{fail(409,"Unknown terminal")}else{ok(path=="/forget")}
        };
        match path{
            "/meta"=>{
                if let Some(m)=b["meta"].as_object(){
                    if m.iter().any(|(k,v)|t.meta.get(k)!=Some(v)){
                        if m.get("sessionId").is_some_and(|id|*id!=t.meta["sessionId"]){
                            t.prompt.input();
                            t.prompt.stopped=Default::default();
                        }
                        std::sync::Arc::make_mut(&mut t.meta).as_object_mut().unwrap().extend(m.clone());
                        t.changed.send_replace(());
                        self.overview.send_replace(());
                    }
                }
            }
            "/write"=>{
                if t.hibernate.is_some(){return fail(409,"Session is hibernating.")}
                let Some(data)=b["data"].as_str() else{return fail(400,"Invalid data")};
                if report::automatic(data){
                    if t.process.as_ref().is_some_and(|p|p.input.try_send(data.into()).is_ok()){
                        return ok(true)
                    }
                    return fail(409,"Terminal input closed or busy")
                }
                if !t.write(data){return fail(409,"Terminal input closed or busy")}
                t.revision+=1;
                t.write=now();
                if b["expectedApp"].is_object(){
                    crate::launch::bind::app(t,data);
                    crate::launch::bind::publish(t,&mut s.probes);
                }
                self.overview.send_replace(());
            }
            "/resize"=>{
                let Some(size)=pty::dims(&b,false) else{return fail(400,"Invalid size")};
                let Some(p)=&t.process else{return ok(false)};
                let done=p.master.lock().ok().is_some_and(|m|
                    m.as_ref().is_some_and(|pty|pty.resize(size).is_ok()));
                if !done{return fail(409,"Resize failed")}
                if t.meta["agent"]=="agy"{t.prompt.resize()}
                if (t.cols,t.rows)!=(size.cols,size.rows){t.buf.before_resize(t.cols,t.rows)}
                t.cols=size.cols;
                t.rows=size.rows;
                t.changed.send_replace(());
                t.revision+=1;
                self.emit(s,json!({"type":"resize","id":id,"cols":size.cols,"rows":size.rows}));
            }
            "/hibernate"=>return self.hibernate(t,b),
            "/kill"|"/forget"=>{
                if let Some(p)=t.process.as_mut(){
                    if p.killer.kill().is_err(){return fail(409,"Terminal is still running")}
                }
                if path=="/forget"{
                    s.terms.remove(id);
                    self.emit(s,json!({"type":"forgot","id":id}));
                }
            }
            _=>return fail(404,"unknown"),
        }
        ok(true)
    }
}
