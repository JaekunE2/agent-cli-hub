use crate::{viewer::Viewer,guard};
use serde_json::{Value,json};

impl Viewer{
    pub fn visibility(&mut self){
        self.visible=if self.hidden||self.preview{None}else{
            self.host.state.lock().ok().and_then(|s|s.terms.get(&self.id)
                .filter(|t|t.generation==self.generation).map(|t|t.viewers.subscribe()))
        };
    }
    pub async fn input(&mut self,mut msg:Value,through:Option<u64>,failed:bool)->Option<Vec<Value>>{
        let mut out=Vec::new();
        let kind=msg["type"].as_str().unwrap_or_default();
        if kind=="viewer"{
            if let Some(visible)=msg["visible"].as_bool(){
                self.hidden=!visible;
                self.renew();
                self.visibility();
                if self.hidden&&msg["deferOutput"]==true{self.deferred=true}
                if msg["probe"]==true{out.push(json!({"type":"viewer-ack"}))}
            }
            return Some(out)
        }
        if self.preview||!matches!(kind,"input"|"resize"){return Some(out)}
        let write=kind=="input";
        let ack=write&&self.ack&&msg.get("seq").is_some();
        if ack{
            if msg["seq"]!=self.seq+1{return Some(out)}
            self.seq=through?;
        }
        let valid=!self.hidden&&if write{
            !failed&&msg["data"].as_str().is_some_and(|s|!s.is_empty()&&s.encode_utf16().count()<=400_000)
        }else{["rows","cols"].iter().all(|k|msg[*k].as_u64().is_some_and(|n|(1..=1000).contains(&n)))};
        if write{msg.as_object_mut()?.remove("expectedApp");}
        let host=self.host.clone();
        let id=self.id.clone();
        let generation=self.generation;
        let ok=if !valid{false}else{tokio::task::spawn_blocking(move||{
            let (metadata,order)={
                let s=host.state.lock().ok()?;
                let t=s.terms.get(&id)?;
                if generation!=t.generation{return None}
                (t.meta.clone(),t.input_order.clone())
            };
            let _turn=order.blocking_lock();
            if write&&guard::allowed(&id,&metadata).is_none(){return Some(false)}
            let mut s=host.state.lock().ok()?;
            let t=s.terms.get(&id)?;
            if t.generation!=generation||s.stopping{return None}
            if !std::sync::Arc::ptr_eq(&t.meta,&metadata)||t.exited.is_some(){return Some(false)}
            let (code,result)=host.control(&mut s,if write{"/write"}else{"/resize"},&id,msg);
            Some(code==200&&result["ok"]==true)
        }).await.ok()??};
        if ack{out.push(json!({"type":"input-ack","ok":ok,"seq":self.seq}))}
        if !ok&&write{out.push(json!({"type":"input-error","error":"터미널에 키 입력을 전달하지 못했습니다."}))}
        Some(out)
    }
}
