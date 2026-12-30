use super::*;
use std::{sync::Mutex,collections::VecDeque};
mod list;
pub(crate) use list::get;
struct Entry{generation:u64,sid:[u8;32],body:V}
static RECENT:Mutex<VecDeque<Entry>>=Mutex::new(VecDeque::new());
fn binding(t:&Term)->[u8;32]{
    use sha2::{Digest,Sha256};
    Sha256::digest(t.meta["sessionId"].as_str().unwrap_or("").as_bytes()).into()
}
#[derive(Default)]
pub(super) struct Attempt{at:u64,row:Option<Entry>}
impl Attempt{
    pub(super) fn found(&mut self,t:&Term,b:&V){
        if t.id.is_empty()||t.id.len()>16||!t.id.bytes().all(|v|v.is_ascii_digit()){return}
        let Some(id)=list::uuid()else{return};
        let keys=b["keys"].as_array().is_some_and(|a|!a.is_empty());
        let mut body=json!({"id":id,"termId":t.id,"at":self.at,"kind":if keys{"keys"}else{"message"},
            "steps":[{"step":"received","at":self.at},{"step":"terminal-found","at":now()}]});
        if let Some(s)=b["deliveryId"].as_str().filter(|s|s.len()==32&&s.bytes().all(|b|b.is_ascii_hexdigit())){
            body["ticket"]=json!(&s[24..]);
        }
        self.row=Some(Entry{generation:t.generation,sid:binding(t),body});
    }
    pub(super) fn workspace(&mut self){
        if let Some(r)=&mut self.row{r.body["steps"].as_array_mut().unwrap().push(json!({"step":"workspace-ok","at":now()}))}
    }
    fn finish(self,(status,v):&Reply){
        let Some(mut row)=self.row else{return};
        let steps=row.body["steps"].as_array_mut().unwrap();
        let step=if v["queued"]==true{"queued"}else if v["ok"]==true{
            steps.push(json!({"step":"pty-write","at":now()}));"accepted"
        }else{"blocked"};
        let mut end=json!({"step":step,"at":now(),"status":status});
        for k in ["code","delivery"]{
            if let Some(s)=v[k].as_str().filter(|s|s.len()<=80&&s.bytes().all(|b|b.is_ascii_alphanumeric()||b"_-".contains(&b))){
                end[k]=json!(s);
            }
        }
        steps.push(end);
        if let Ok(mut rows)=RECENT.lock(){rows.push_front(row);rows.truncate(200)}
    }
}
impl Host{
    pub fn chat(&self,packet:V)->Reply{
        let mut trace=Attempt{at:now(),row:None};
        let result=self.chat_inner(packet,&mut trace);
        trace.finish(&result);
        result
    }
}
