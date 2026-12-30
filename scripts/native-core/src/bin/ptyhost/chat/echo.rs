use super::*;
use std::{sync::Mutex,collections::VecDeque};
use sha2::{Digest,Sha256};
mod frame;
mod advance;
pub(super) use advance::after;
#[cfg(test)]mod tests;
fn normalize(text:&str)->String{text.split_whitespace().collect::<Vec<_>>().join(" ")}
fn hash(text:&str)->[u8;32]{Sha256::digest(text.as_bytes()).into()}
#[derive(Default,Clone)]
pub(super) struct Frame{digest:[u8;32],queued:u16,draft:bool,spinner:bool,working:bool,flush:bool,edit:bool,total:u16}
impl Frame{pub(super) fn empty_queue(&self)->bool{self.total==0}}
struct Sent{term:String,generation:u64,session:V,input_seq:u64,view:Frame,at:u64,issued:bool}
static RECENT:Mutex<VecDeque<Sent>>=Mutex::new(VecDeque::new());
pub(super) fn scan(lines:&[String],b:&V,agent:&str)->Option<Frame>{
    let text=prompt::body(b);
    if b["submit"]!=true||b["nativeSlash"]==true||b["interactiveReply"]==true||text.is_empty()||text.len()>24000{return None}
    Some(frame::scan(lines,text,agent))
}
pub(super) fn remember(t:&Term,screen:&ready::Screen){
    let Some(view)=&screen.frame else{return};
    if let Ok(mut list)=RECENT.lock(){
        list.retain(|s|s.term!=t.id);
        if list.len()>=128{list.pop_front();}
        list.push_back(Sent{term:t.id.clone(),generation:t.generation,session:t.meta["sessionId"].clone(),
            input_seq:t.prompt.input_seq,view:view.clone(),at:now(),issued:false})
    }
}
pub(super) fn retry(host:&Host,t:&mut Term,b:&V,s:&ready::Screen)->Option<Reply>{
    if s.blocked||s.search||b["immediate"]!=true||b["resendIfMissing"]!=true{return None}
    let v=s.frame.as_ref()?;
    let (draft,queued,working,issued)={
        let recent=RECENT.lock().ok()?;
        let old=recent.iter().find(|r|r.term==t.id&&r.generation==t.generation&&r.input_seq==t.prompt.input_seq
            &&r.session==t.meta["sessionId"]&&now().saturating_sub(r.at)<=120000&&r.view.digest==v.digest)?;
        (s.draft&&v.draft,v.queued>old.view.queued,v.working&&!old.view.spinner,old.issued)
    };
    if s.draft&&!draft{return None}
    let key=if working||issued{""}else if queued&&v.flush{"\x1bm"}
        else if queued&&s.busy&&s.steer&&t.agent()=="codex"{"\t"}
        else if queued&&s.busy&&v.edit{"\x1b"}else if queued{""}
        else if draft{if s.steer&&s.busy{"\t"}else{"\r"}}else{return None};
    if !key.is_empty(){
        if !advance::key(t,key){return Some(fail("INPUT_FAILED","입력을 전달하지 못했습니다."))}
        if key=="\x1b"{advance::after(host,t,b,true)}
        else if key=="\r"&&t.agent()=="agy"{advance::after(host,t,b,false)}
    }
    Some((200,json!({"ok":true,"immediate":true,"alreadyRecognized":key.is_empty(),"steered":key=="\t",
        "flushedQueued":key=="\x1bm","confirming":key=="\x1b"})))
}

