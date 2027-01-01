use crate::viewer::Viewer;
use serde_json::{Value,json};

impl Viewer{
    pub fn output(&mut self,initial:bool)->Option<Vec<Value>>{
        let mut frames=Vec::new();
        let state=self.host.state.lock().ok()?;
        let t=state.terms.get(&self.id)?;
        if self.generation!=t.generation{return None}
        if self.hidden&&self.deferred&&t.exited.is_none(){return Some(frames)}
        if self.size!=(t.cols,t.rows){
            self.size=(t.cols,t.rows);
            frames.push(json!({"type":"resize","cols":t.cols,"rows":t.rows,
                "inputAck":self.ack,"recovered":self.deferred,"relayHeartbeat":initial&&self.lease.is_some()}));
        }
        let diff=t.buf.end.saturating_sub(self.offset) as usize;
        if initial||diff>0{
            let limit=if self.preview{24576}else{400000};
            let reset=diff>if self.preview{limit}else{1_000_000};
            let delta=self.resume.take().and_then(|c|t.since(&self.host,&c));
            let resumed=delta.is_some();
            let mut data=delta.unwrap_or_else(||t.buf.last(if initial||reset{limit}else{diff}));
            if !resumed&&(initial||reset)&&diff>limit{
                if let Some(i)=data.find('\n').filter(|&i|i<512){data.drain(..=i);}
            }
            let mut frame=json!({"type":"data","replay":self.deferred});
            if self.ack{
                frame["cursor"]=t.output_cursor(&self.host).into();
                if initial{frame["resumed"]=resumed.into();}
            }
            if !self.preview&&(initial||reset||self.deferred){
                let sizes=t.buf.sizes(&data);
                if !sizes.is_empty(){frame["sizes"]=json!(sizes)}
            }
            if reset&&!initial{data.insert_str(0,"\x1bc");frame["sizes"]=Value::Null;}
            self.offset=t.buf.end;
            frame["data"]=data.into();
            frames.push(frame);
        }
        self.deferred=false;
        if let Some(code)=t.exited{
            if !self.exited{frames.push(json!({"type":"exit","code":code}));self.exited=true;}
        }
        Some(frames)
    }
}
