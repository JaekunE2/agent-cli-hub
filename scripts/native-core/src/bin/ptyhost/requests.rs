use crate::{gateway::Host,state::{State,Term},pty};
use serde_json::{Value,json};
mod sources;
pub type Reply=(u16,Value);
pub fn fail(code:u16,msg:&str)->Reply{(code,json!({"ok":false,"error":msg}))}
pub fn ok(value:bool)->Reply{(200,json!({"ok":value}))}
impl Host{
    pub fn handle(&self,s:&mut State,path:&str,b:Value)->Reply{
        let pid=std::process::id();
        let id=match &b["id"]{
            Value::String(v)=>v.clone(),Value::Number(n)=>n.to_string(),_=>String::new()
        };
        if path=="/schedule-sources"{return sources::read(s,&b)}
        if path=="/info"{
            if b["health"]==true{
                let rows=s.terms.get(&id).map(|t|json!({"id":t.id,"startedAt":t.started,"exited":t.exited}))
                    .into_iter().collect::<Vec<_>>();
                return (200,json!({"pid":pid,"runtime":"rust","terms":rows}))
            }
            let compact=b["display"]==true;
            let fields=|t:&Term|{
                let mut row=if compact{t.display()}else{t.info()};
                if compact&&b["folders"]!=true{crate::approval::timeline::collect(t,&mut row)}
                if compact&&b["folders"]==true{
                    let v=&t.meta["workspaceFolders"]["applied"];
                    if v.is_object(){
                        row["applied"]=json!({"revision":v["revision"],"primaryCwd":v["primaryCwd"],
                            "referenceDirs":v["referenceDirs"],"observedAt":v["observedAt"],"method":v["method"]});
                    }
                }
                if compact&&b["git"]==true&&t.meta["remoteRun"].is_null(){
                    if let Some(hint)=t.buf.folder(){row["gitShellFolder"]=json!(hint)}
                }
                row
            };
            return (200,json!({"pid":pid,"startedAt":self.started,"runtime":"rust","display":compact,"modelObservation":true,
                "snapshot":true,"chatInput":true,"quickApproval":true,"sessionLaunch":true,"projectLaunch":true,"scheduleLaunch":true,"streamReceipts":true,"hibernation":true,"lifecycle":true,"terms":s.terms.values().map(fields).collect::<Vec<_>>()}))
        }
        if path=="/buf"{
            let Some(t)=s.terms.get(&id) else{return fail(404,"no such terminal")};
            return (200,json!({"buf":t.buf.last(1_000_000),"revision":t.revision,"lastWriteAt":t.write}))
        }
        if s.stopping{return fail(409,"PTY shutdown is already in progress.")}
        if path=="/shutdown-if-idle"||path=="/shutdown"{
            if path=="/shutdown-if-idle" && b["expectedPid"]!=pid{
                return fail(409,"The verified PTY host changed.")
            }
            if s.terms.values().any(|t|t.process.is_some()){
                return fail(409,"Close the active Hub terminals before shutting down the PTY host.")
            }
            s.stopping=true;
            std::thread::spawn(||{
                std::thread::sleep(std::time::Duration::from_millis(300));
                std::process::exit(0)
            });
            return (200,json!({"ok":true,"terms":s.terms.len()}))
        }
        if path=="/launch"{return self.launch(s,b)}
        if path=="/spawn"{
            if id.is_empty(){return fail(400,"Invalid terminal id")}
            if s.terms.contains_key(&id){return fail(409,"terminal exists")}
            s.generation+=1;
            let Some(term)=pty::open(self.clone(),id.clone(),s.generation,&b)
                else{return fail(500,"ConPTY launch failed")};
            let info=term.info();
            s.terms.insert(id,term);
            self.emit(s,json!({"type":"spawned","term":info}));
            return (200,info)
        }
        self.control(s,path,&id,b)
    }
}
