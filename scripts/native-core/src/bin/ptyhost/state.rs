use crate::pty::Process;
use std::{collections::BTreeMap,time::{SystemTime,UNIX_EPOCH}};
use serde_json::{Value,json};

pub fn now()->u64{
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64
}
#[derive(Default)]
pub struct State{
    pub terms:BTreeMap<String,Term>,
    pub seq:u32,
    pub probes:u64,
    pub stopping:bool,
    pub generation:u64,
}

pub struct Term{
    pub id:String,
    pub generation:u64,
    pub pid:u32,
    pub process:Option<Process>,
    pub wake_id:Option<String>,
    pub meta:std::sync::Arc<Value>,
    pub probe:Option<Value>,
    pub input_order:std::sync::Arc<tokio::sync::Mutex<()>>,
    pub prompt:crate::approval::Prompt,
    pub cols:u16,
    pub rows:u16,
    pub started:u64,
    pub revision:u64,
    pub write:u64,
    pub output_at:u64,
    pub recent:crate::stream::Recent,
    pub chat_receipts:std::collections::VecDeque<(String,Value)>,
    pub buf:crate::buffer::History,
    pub screen:std::sync::Arc<std::sync::Mutex<crate::read::Cache>>,
    pub changed:tokio::sync::watch::Sender<()>,
    pub viewers:tokio::sync::watch::Sender<()>,
    pub exited:Option<u32>,
    pub hibernate:Option<(String,u64)>,
}
impl Term{
    fn shell(&self)->Value{
        json!({"id":self.id,"pid":self.pid,"startedAt":self.started,
            "lastOutputAt":self.output_at,"lastInputAt":self.write,
            "cols":self.cols,"rows":self.rows,"exited":self.exited})
    }
    pub fn display(&self)->Value{
        let mut data=crate::term::display(&self.shell(),&self.meta);
        crate::approval::decorate(self,&mut data);
        self.prompt.stopped.observe(&mut data,now());
        crate::approval::stall::decorate(self,&mut data);
        data
    }
    pub fn info(&self)->Value{
        let mut row=self.shell();
        row["meta"]=self.meta.as_ref().clone();
        row
    }
    pub fn write(&mut self,data:&str)->bool{
        let sent=self.process.as_ref().is_some_and(|p|p.input.try_send(data.to_owned()).is_ok());
        if sent{
            let busy=crate::approval::interrupt::busy(self,data);
            crate::approval::timeline::input(self,data);
            self.prompt.input();
            self.prompt.stopped.accepted(data,busy);
        }
        sent
    }
}
