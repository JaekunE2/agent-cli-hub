use super::*;
use std::{sync::mpsc,time::Instant};
const TTL:Duration=Duration::from_secs(120);
#[cfg(test)] mod tests;

pub struct Pending{
    pub view:V,
    tx:mpsc::Sender<String>,
    end:Instant,
}

impl Job {
    pub(in crate::structured) fn project_question_title(&self)->Result<Option<String>>{
        let live=self.live.lock().map_err(|_|IO)?;
        Ok(live.question.as_ref().filter(|p|p.view["localOnly"]!=true&&p.view["secret"]!=true&&
            p.view["isSecret"]!=true).map(|p|text(&p.view["title"]).to_owned()))
    }
    pub(in crate::structured) fn project_question(&self,b:&V)->Result<bool>{
        let live=self.live.lock().map_err(|_|IO)?;
        let Some(p)=&live.question else{return Ok(false)};
        let s=text(&b["value"]).trim();
        Ok(live.doc["projectReceipt"].is_string()&&!*self.stop.borrow()&&p.view["id"]==b["promptId"]&&
            p.view["localOnly"]!=true&&p.view["secret"]!=true&&p.view["isSecret"]!=true&&
            !s.is_empty()&&s.encode_utf16().count()<=10000&&
            (rows(&p.view["buttons"]).is_empty()||rows(&p.view["buttons"]).iter().any(|v|v["value"]==s)))
    }
    pub(in crate::structured) fn renew_project_question(&self,b:&V)->Result<()>{
        let mut live=self.live.lock().map_err(|_|IO)?;
        if let Some(p)=live.question.as_mut().filter(|p|p.view["id"]==b["promptId"]){
            p.view["id"]=json!(uuid()?);
            self.changed.send_modify(|n|*n+=1);
        }
        Ok(())
    }
    pub fn answer(&self,b:&V)->Result<()>{
        let mut live=self.live.lock().map_err(|_|IO)?;
        let pending=live.question.as_ref().filter(|p|p.view["id"]==b["promptId"]).ok_or(CONFLICT)?;
        if Instant::now()>=pending.end{return Err(CONFLICT)}
        let s=text(&b["value"]).trim();
        if pending.view["localOnly"]==true{
            if input::sandboxed(b)||!crate::structured::notice::ordinary(b,&json!({"role":"user"})){return Err(cli::DENIED)}
            if b["action"]!="answer"||b["id"]!=self.id||b.get("settingsRevision").is_some_and(|v|!v.is_u64()){
                return Err(CONFLICT)
            }
            input::validation::settings(&live.doc,b)?;
            // The one-use ID selects the immutable request held by this job. Never accept replacement arguments.
            let choices=rows(&pending.view["buttons"]).iter().chain(rows(&pending.view["suggestions"]));
            if !choices.into_iter().any(|choice|choice["value"]==s)||b.as_object().is_none_or(|o|o.keys().any(|k|
                !matches!(k.as_str(),"action"|"id"|"settingsRevision"|"promptId"|"value"|"revision"))){
                return Err(CONFLICT)
            }
            if b.get("revision").is_some(){delivery::revision(&live.doc,b)?;}
        }
        if s.is_empty() || s.encode_utf16().count()>10000{return Err(bad("질문 또는 답변을 확인하세요."))}
        if *self.stop.borrow(){return Err(CONFLICT)}
        pending.tx.send(s.to_owned()).map_err(|_|CONFLICT)?;
        live.question=None;
        live.doc["status"]=json!("working");
        if let Some(t)=self.tracker.get(){t.waiting(false)}
        self.changed.send_modify(|n|*n+=1);
        Ok(())
    }

    pub fn ask(&self,q:&V,token:&str,shutdown:&watch::Receiver<bool>)->Result<Option<String>>{
        if self.remote || !valid_id(&self.id) || q["secret"]==true || q["isSecret"]==true{return Ok(None)}
        let Some(title)=["question","header","title"].into_iter().map(|k|text(&q[k])).find(|s|!s.is_empty()) else{return Ok(None)};
        let clean=|s:&str,n|crate::redaction::clean(s,token).chars().take(n).collect::<String>();
        let options=rows(&q["options"]).iter().filter_map(|o|o["label"].as_str().or_else(||o.as_str())).take(12)
            .map(|s|json!({"label":clean(s,300),"value":clean(s,1000)})).collect::<Vec<_>>();
        let view=json!({"id":uuid()?,"title":clean(title,2000),"buttons":[],"suggestions":options});
        self.wait_answer(view,token,shutdown)
    }
    pub fn approve_read(&self,title:&str,label:&str,token:&str,shutdown:&watch::Receiver<bool>)->Result<bool>{
        if !self.interactive||self.remote||!valid_id(&self.id){return Err(cli::DENIED)}
        let end=Instant::now()+TTL;
        let view=json!({"id":uuid()?,"title":title,"localOnly":true,"buttons":[],
            "expiresAt":now()+TTL.as_millis() as u64,
            "suggestions":[{"label":"거부","value":"거부"},{"label":label,"value":label}]});
        Ok(self.wait_answer(view,token,shutdown)?.as_deref()==Some(label)&&Instant::now()<end)
    }
    pub fn approve_action(&self,title:&str,label:&str,token:&str,shutdown:&watch::Receiver<bool>)->Result<Option<Instant>>{
        let end=Instant::now()+TTL;
        if !self.interactive||self.remote||!valid_id(&self.id){return Err(cli::DENIED)}
        let view=json!({"id":uuid()?,"title":title,"localOnly":true,
            "expiresAt":now()+TTL.as_millis() as u64,"buttons":[
            {"label":"거부","value":"deny"},{"label":label,"value":"allow-once"}
        ]});
        match self.wait_answer(view,token,shutdown)?{
            Some(answer)=>Ok((answer=="allow-once").then_some(end)),
            None if !*self.stop.borrow()&&!*shutdown.borrow()=>Err((Code::GATEWAY_TIMEOUT,"승인 기한이 지나 실행하지 않았습니다.")),
            None=>Ok(None),
        }
    }
    fn wait_answer(&self,view:V,token:&str,shutdown:&watch::Receiver<bool>)->Result<Option<String>>{
        let end=Instant::now()+TTL;
        let (tx,rx)=mpsc::channel();
        {
            let mut live=self.live.lock().map_err(|_|IO)?;
            if *self.stop.borrow() || live.question.is_some(){return Ok(None)}
            live.doc["status"]=json!("waiting");
            if let Some(t)=self.tracker.get(){t.waiting(true)}
            live.question=Some(Pending{view,tx,end});
            self.changed.send_modify(|n|*n+=1);
        }
        self.notice("waiting",token);
        while Instant::now()<end && !*self.stop.borrow() && !*shutdown.borrow(){
            match rx.recv_timeout(Duration::from_millis(100).min(end.saturating_duration_since(Instant::now()))){
                Ok(s)=>return Ok(Some(crate::redaction::clean(&s,token).chars().take(10000).collect())),
                Err(mpsc::RecvTimeoutError::Timeout)=>continue,
                Err(_)=>break,
            }
        }
        let mut live=self.live.lock().map_err(|_|IO)?;
        if live.question.is_none()&&!*self.stop.borrow()&&!*shutdown.borrow(){
            return Ok(rx.try_recv().ok().map(|s|crate::redaction::clean(&s,token).chars().take(10000).collect()))
        }
        live.question=None;
        if let Some(t)=self.tracker.get(){t.waiting(false)}
        if live.doc["status"]=="waiting"{live.doc["status"]=json!("working")}
        self.changed.send_modify(|n|*n+=1);
        Ok(None)
    }
}
