use crate::{gateway::Host,guard,requests::{fail,Reply},schedule_term,state::now};
use serde_json::{Value,json};
use std::sync::Arc;
impl Host{
    pub fn scheduled(&self,b:&Value)->Reply{
        let target=&b["target"];
        let Some(id)=target["termId"].as_str()else{return fail(400,"Missing terminal")};
        let Some(run)=b["runId"].as_str().filter(|s|s.len()==36&&s.bytes().all(|c|c.is_ascii_hexdigit()||c==b'-'))
            else{return fail(400,"Invalid run")};
        let Some(text)=b["prompt"].as_str().filter(|s|schedule_term::prompt(s))
            else{return fail(400,"Invalid prompt")};
        crate::approval::refresh(self,Some(id));
        let changed=||fail(409,"Terminal unavailable or changed");
        let Some((meta,generation,started))=self.state.lock().ok().and_then(|s|
            s.terms.get(id).map(|t|(t.meta.clone(),t.generation,t.started)))else{return changed()};
        if meta["projectTask"]["runId"].is_string()&&
            crate::chat::project::valid(&meta["projectTask"],id,started).is_none(){return changed()}
        if guard::allowed(id,&meta).is_none(){return fail(403,"Workspace unavailable")}
        let Ok(mut state)=self.state.lock()else{return changed()};
        if state.stopping{return changed()}
        let Some(t)=state.terms.get_mut(id)else{return changed()};
        if !Arc::ptr_eq(&meta,&t.meta)||generation!=t.generation||t.hibernate.is_some(){return changed()}
        let info=t.info();
        if !schedule_term::matches(&info,target){return changed()}
        if meta["scheduleReceipt"]["runId"]==run{
            return (200,meta["scheduleReceipt"].clone())
        }
        if t.prompt.pending()||!schedule_term::idle(&info)||b["lastInputAt"]!=t.write{return changed()}
        let data=format!("\x1b[200~{text}\n\n[스케줄 실행 ID: {run}]\x1b[201~\r");
        if !t.write(&data){return changed()}
        t.write=now();
        t.revision+=1;
        let receipt=json!({"runId":run,"at":t.write,"ok":true});
        Arc::make_mut(&mut t.meta)["scheduleReceipt"]=receipt.clone();
        self.overview.send_replace(());
        (200,receipt)
    }
}
