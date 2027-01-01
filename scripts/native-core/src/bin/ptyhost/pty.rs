use crate::{gateway::Host,state::{Term,now}};
use portable_pty::{ChildKiller,CommandBuilder,MasterPty,PtySize,native_pty_system};
use std::sync::{Arc,Mutex,mpsc::SyncSender};
use serde_json::{Value,json};
mod codex;

pub type Master=Arc<Mutex<Option<Box<dyn MasterPty+Send>>>>;
pub struct Process{
    pub master:Master,
    pub input:SyncSender<String>,
    pub killer:Box<dyn ChildKiller+Send+Sync>,
}
pub fn dims(b:&Value,defaults:bool)->Option<PtySize>{
    let val=|key:&str,d:u64|{
        let n=match b.get(key){None if defaults=>d,_=>b[key].as_u64()?};
        (1..=32767).contains(&n).then_some(n as u16)
    };
    Some(PtySize{cols:val("cols",120)?,rows:val("rows",32)?,..Default::default()})
}
pub fn open(host:Host,id:String,generation:u64,b:&Value)->Option<Term>{
    let size=dims(b,true)?;
    let mut cmd=CommandBuilder::new(b["cmd"].as_str()?);
    if let Some(args)=b.get("args"){
        for arg in args.as_array()?{cmd.arg(arg.as_str()?);}
    }
    if let Some(dir)=b["cwd"].as_str(){cmd.cwd(dir);}
    if !b["env"].is_null(){
        cmd.env_clear();
        for (k,v) in b["env"].as_object()?{
            if !v.is_null() && !k.eq_ignore_ascii_case("__COMPAT_LAYER"){
                cmd.env(k,v.as_str().map(String::from).unwrap_or_else(||v.to_string()));
            }
        }
    }else{cmd.env_remove("__COMPAT_LAYER");}
    let pair=native_pty_system().openpty(size).ok()?;
    let read=pair.master.try_clone_reader().ok()?;
    let write=pair.master.take_writer().ok()?;
    let write=if b["meta"]["agent"]=="codex"{Box::new(codex::Input(write))}else{write};
    let child=pair.slave.spawn_command(cmd).ok()?;
    drop(pair.slave);
    let pid=child.process_id().unwrap_or_default();
    let killer=child.clone_killer();
    let master=Arc::new(Mutex::new(Some(pair.master)));
    let output=host.output(id.clone(),generation);
    let input=crate::pty_io::start(master.clone(),child,read,write,output);
    Some(Term{id,generation,pid,wake_id:None,probe:None,input_order:Default::default(),prompt:Default::default(),process:Some(Process{master,input,killer}),
        meta:Arc::new(b["meta"].as_object().cloned().map(Value::Object).unwrap_or(json!({}))),
        cols:size.cols,rows:size.rows,started:now(),revision:0,write:0,output_at:0,
        screen:Default::default(),changed:tokio::sync::watch::channel(()).0,
        viewers:tokio::sync::watch::channel(()).0,
        chat_receipts:Default::default(),recent:Default::default(),buf:Default::default(),exited:None,hibernate:None})
}
