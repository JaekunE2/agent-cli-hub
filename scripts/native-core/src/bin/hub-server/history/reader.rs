use super::{Source,parse::{self,Info},V};
mod questions;
use std::{fs::File,io::{BufReader,BufRead,Read}};
const MAX:u64=8*1024*1024;
pub struct Reader{
    input:BufReader<File>,end:u64,pos:u64,buf:Vec<u8>,agent:&'static str,id:String,
}
impl Reader{
    pub fn open(src:&Source)->Option<Self>{
        let file=src.file()?;
        let end=file.metadata().ok()?.len();
        Some(Self{input:BufReader::with_capacity(65536,file),end,pos:0,buf:vec![],agent:src.agent,id:src.id.clone()})
    }
    pub fn seek(&mut self,pos:u64)->Option<()>{
        if self.pos!=pos{
            self.input.seek_relative(i64::try_from(pos).ok()?-i64::try_from(self.pos).ok()?).ok()?;
            self.pos=pos;
        }
        Some(())
    }
    // Verify both ends of the indexed prefix before trusting it after growth.
    pub fn boundary(&mut self,len:u64)->Option<String>{
        if len>self.end{return None}
        let mut bytes=[0;1024];
        let size=len.min(512) as usize;
        self.seek(0)?;
        self.input.read_exact(&mut bytes[..size]).ok()?;
        self.pos=size as u64;
        self.seek(len-size as u64)?;
        self.input.read_exact(&mut bytes[512..512+size]).ok()?;
        self.pos=len;
        Some(crate::remote_rows::hash(&bytes))
    }
    pub fn next(&mut self,info:&mut Info)->Option<(u64,bool,Option<V>)>{
        let start=self.pos;
        self.buf.clear();
        let n=(&mut self.input).take(MAX.min(self.end-start)).read_until(b'\n',&mut self.buf).ok()?;
        if n==0{return None}
        self.pos+=n as u64;
        let mut complete=self.buf.ends_with(b"\n");
        if !complete&&self.pos<self.end{
            let count=(&mut self.input).take(self.end-self.pos).skip_until(b'\n').ok()?;
            self.pos+=count as u64;
            complete=self.pos<self.end;
            return Some((start,complete,None))
        }
        let line=&self.buf;
        if self.agent=="codex"&&line.len()>1024{
            let head=String::from_utf8_lossy(&line[..256]);
            if head.contains("\"type\":\"function_call_output\"")||head.contains("\"type\":\"custom_tool_call_output\""){
                if complete{
                    if let Some(activity)=info.activity.as_mut(){activity.output(line)}
                    if let Some(work)=info.work.as_mut(){work.output(super::work::Line{at:start,raw:line});work.update(&mut info.goal)}
                }
                return Some((start,complete,None))
            }
            if head.contains("\"type\":\"reasoning\""){return Some((start,complete,None))}
            if head.contains("\"type\":\"token_count\""){
                if complete{if let Some(u)=info.usage.as_mut(){u.line(line,&mut info.goal)}}
                return Some((start,complete,None))
            }
        }
        let item=if complete&&info.work.is_some(){
            parse::indexed(self.agent,&self.id,super::work::Line{at:start,raw:line},info)
        }else{parse::row(self.agent,line,info,complete)};
        Some((start,complete,item))
    }
    pub(super) fn evidence(&mut self,pos:u64,len:usize)->Option<&[u8]>{
        if len==0||len>512*1024||pos.checked_add(len as u64)?>self.end{return None}
        self.seek(pos)?;
        self.buf.resize(len,0);
        self.input.read_exact(&mut self.buf).ok()?;
        self.pos+=len as u64;
        Some(&self.buf)
    }
    pub fn message(&mut self,pos:u64)->Option<V>{
        self.seek(pos)?;
        self.next(&mut Info::default())?.2
    }
    pub fn pos(&self)->u64{self.pos}
    pub fn len(&self)->u64{self.end}
}
// A new Codex chat may have only a complete session header. Never infer
// ownership from the filename or make an empty transcript resumable.
pub(super) fn smart_ready(src:&Source)->Option<bool>{
    if let Some(info)=super::catalog::preview(src){return Some(!info.auto)}
    if src.agent!="codex"{return None}
    let mut reader=Reader::open(src)?;
    let mut info=Info::default();
    let (_,complete,_)=reader.next(&mut info)?;
    if !complete||reader.pos()!=reader.len()||info.auto||info.cwd.is_empty(){return None}
    let meta:V=serde_json::from_slice(&reader.buf).ok()?;
    Some(meta["type"]=="session_meta"&&meta["payload"]["id"]==src.id)
}
mod recent;
pub fn preview(src:&Source)->Option<Info>{
    let mut reader=Reader::open(src)?;
    let mut info=Info::default();
    while reader.pos()<524288&&info.first.is_empty(){
        if src.agent=="agy"&&reader.pos()==reader.len(){break}
        reader.next(&mut info)?;
    }
    recent::sample(src,&mut reader,&mut info);
    info.goal=Default::default();
    Some(info)
}
