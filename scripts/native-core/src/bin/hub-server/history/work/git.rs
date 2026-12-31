use super::*;
use crate::{git_review::reply_changes::chat,sessions::disk};
#[derive(Default,Clone)]
pub(in crate::history) struct Changes{
    pub(super) sid:String,
    entries:VecDeque<(String,V)>,
}
impl Changes{
    fn file(&self)->Option<disk::File>{
        let id=crate::schedule::storage::digest(self.sid.as_bytes());
        disk::File::open(format!("data/chat-changes/{id}.json")).ok()
    }
    pub(in crate::history) fn bind(&mut self,id:&str){
        if self.sid==id{return}
        self.sid=id.into();
        self.entries=self.file().and_then(|f|f.read().ok()?).and_then(|v|serde_json::from_value(v).ok()).unwrap_or_default();
    }
    pub(super) fn resolve(&mut self,t:&Turn)->Option<V>{
        if self.sid.is_empty(){return None}
        if let Some((_,v))=self.entries.iter().find(|(id,_)|*id==t.id){return Some(v.clone())}
        let files=chat::finish(&self.sid,t.started,&t.tags,t.answer.is_some()&&t.files.is_empty())?;
        if self.entries.len()>=64{self.entries.pop_front();}
        self.entries.push_back((t.id.clone(),files.clone()));
        if let Some(f)=self.file(){let _=f.save(&json!(self.entries));}
        Some(files)
    }
}
