use super::{stream::Lines,book,Hub,files,policy,catalog};
use super::super::goal::Report;
use crate::usage::millis;
use std::sync::Mutex;
mod events;
struct Data{
    report:Report,lines:Lines,latest:i64,done:bool,
}
pub(crate) struct Tracker{
    session:String,hub:Hub,suffix:String,inner:Mutex<Data>,
}
impl Tracker{
    pub(crate) fn open(h:&Hub,session:&str,agent:&str,channel:&str,source:&str,continuation:bool)->Option<Self>{
        if !matches!(channel,"direct"|"structured")||agent=="gflow"||source.is_empty()||source.len()>256{return None}
        if !files::valid(session)&&!crate::structured::valid_id(session){return None}
        let book=book::read(session,None,h)?;
        if book["enabled"]!=true{return None}
        let p=policy::read()?;
        if p.hidden.contains(session)||p.owners.contains_key(session){return None}
        if crate::structured::valid_id(session){
            if policy::load("config.json")?["operator"]["apiChatId"]==session||!crate::structured::visible(session){return None}
        }else{
            if !files::valid(session)||!super::super::reader::smart_ready(&catalog::lookup(session)?)?{return None}
        }
        let now=millis();
        let report=if continuation{
            Report::resume(&book,source,now)?
        }else{
            let key=crate::auth::random().ok()?;
            Report::new(&key[..24],agent,channel,source,now)
        };
        let suffix=super::instruction(report.value()["requestId"].as_str()?);
        book::record(h,session,report.value())?;
        let inner=Mutex::new(Data{report,lines:Lines::default(),latest:now,done:false});
        Some(Self{inner,session:session.into(),hub:h.clone(),suffix})
    }
    pub(crate) fn suffix(&self)->String{self.suffix.clone()}
    fn publish(&self,data:&mut Data){
        let now=millis();
        let row=data.report.snapshot(now);
        data.latest=now;
        let (session,hub)=(self.session.clone(),self.hub.clone());
        let row_state_waiting=row["status"]=="waiting";
        let persist=move||{book::record(&hub,&session,&row);};
        // The structured driver finishes on a blocking thread before exposing the question.
        if data.done&&row_state_waiting{persist();return}
        if let Ok(rt)=tokio::runtime::Handle::try_current(){rt.spawn_blocking(persist);}
        else{persist()}
    }
}
