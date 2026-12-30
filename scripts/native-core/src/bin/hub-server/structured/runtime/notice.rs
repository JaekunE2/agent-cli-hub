use super::*;

impl Job{
    pub(super) fn notice(&self,status:&'static str,token:&str){
        if !crate::push::ready()||!self.interactive||!valid_id(&self.id){return}
        let Ok(live)=self.live.lock()else{return};
        let doc=&live.doc;
        let Some(msg)=rows(&doc["messages"]).last()else{return};
        if !super::super::notice::ordinary(doc,msg){return}
        let status=if status=="done"&&!rows(&doc["pendingQuestions"]).is_empty(){"waiting"}else{status};
        super::super::notice::send("structured",&self.id,text(&doc["agent"]),status,token);
    }
}
