use super::*;
use crate::history::smart::Tracker;

impl Job {
    pub async fn start_smart(self:&Arc<Self>,h:&Hub,direct:Option<V>){
        let (session,agent,channel,source,continuation)=if let Some(row)=direct {
            let id=text(&row["sessionId"]);
            let source=text(&row["id"]);
            if id.is_empty() || source.is_empty() || row["cooperation"]==true || row["compareId"].is_string(){return}
            (id.to_owned(),text(&row["agent"]).to_owned(),"direct",source.to_owned(),false)
        }else{
            let Ok(live)=self.live.lock() else{return};
            let c=&live.doc;
            let Some(m)=rows(&c["messages"]).last() else{return};
            let continuation=c["agent"]=="codex"&&text(&m["origin"]).starts_with("codex-question:");
            if !valid_id(&self.id) || c["projectReceipt"].is_string() || c["projectReadOnly"]==true ||
                m["role"]!="user" || !continuation&&!text(&m["origin"]).is_empty() || text(&m["id"]).is_empty(){return}
            let source=if continuation{
                let Some(prior)=rows(&c["messages"]).iter().rev().find(|msg|
                    msg["role"]=="user"&&text(&msg["origin"]).is_empty())else{return};
                text(&prior["id"])
            }else{text(&m["id"])};
            (self.id.clone(),text(&c["agent"]).to_owned(),"structured",source.to_owned(),continuation)
        };
        let h=h.clone();
        if let Ok(Some(t))=spawn_blocking(move||Tracker::open(&h,&session,&agent,channel,&source,continuation)).await{
            let _=self.tracker.set(t);
        }
    }

    pub fn model_input(&self)->Result<V>{
        let mut doc=self.context()?;
        if let Some(t)=self.tracker.get(){
            let last=doc["messages"].as_array_mut().and_then(|m|m.last_mut()).ok_or(IO)?;
            last["text"]=json!(format!("{}{}",text(&last["text"]),t.suffix()));
        }
        Ok(doc)
    }

    pub fn end_smart(&self,stopped:bool,ok:bool){
        let Some(t)=self.tracker.get() else{return};
        let Ok(mut live)=self.live.lock() else{return};
        let status=if stopped || *self.stop.borrow(){"stopped"}else if !ok{"failed"}
            else if !rows(&live.doc["pendingQuestions"]).is_empty(){"waiting"}else{"done"};
        live.partial=t.finish(&std::mem::take(&mut live.raw),status);
        live.units=live.partial.encode_utf16().count();
    }
}
