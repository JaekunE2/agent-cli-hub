use super::*;
mod follow;
pub(super) use follow::Follow;
fn update(t:&mut V,status:&str,ts:i64,msg:&str){
    if ts>0&&["startedAt","finishedAt","resumedAt"].iter().any(|k|t[*k].as_i64().is_some_and(|at|at>ts)){return}
    if t["status"]=="stopped"&&status!="running"{return}
    t["status"]=status.into();
    if status=="running"{
        t["finishedAt"]=V::Null;
        t["resumedAt"]=ts.into();
        t["lastMessage"]="".into()
    }else{
        t["finishedAt"]=ts.into();
        if !msg.is_empty(){t["lastMessage"]=json!(msg.chars().take(6000).collect::<String>())}
    }
}
impl Activity{
    pub(super) fn item(&mut self,item:&V,ts:i64){
        let child=text(&item["agent_thread_id"]);
        if !files::valid(child)||child==self.session{return}
        let Some(t)=self.tasks.iter_mut().rev().find(|t|t["id"]==item["id"]||t["targetSessionId"]==child)else{return};
        if t["targetSessionId"].is_string()&&t["targetSessionId"]!=child{return}
        t["targetSessionId"]=child.into();
        match text(&item["kind"]){
            "started"=>{
                if t["status"]=="done"{update(t,"running",ts,"")}
                let path=text(&item["agent_path"]);
                if !path.is_empty()&&path.len()<=160&&!path.chars().any(char::is_control){t["_path"]=path.into()}
            }
            "completed"=>update(t,"done",ts,""),
            "failed"|"interrupted"|"closed"=>update(t,"stopped",ts,""),
            _=>{}
        }
    }
    pub(super) fn answer(&mut self,item:&V,ts:i64){
        let author=text(&item["author"]);
        if author.is_empty(){return}
        let Some(t)=self.tasks.iter_mut().rev().find(|t|t["_path"]==author)else{return};
        let msg=crate::history::parse::content(&item["content"]).replace("\r\n","\n");
        if !msg.starts_with("Message Type: FINAL_ANSWER\n"){return}
        if let Some((_,value))=msg.split_once("\nPayload:\n"){update(t,"done",ts,value)}
    }
}
