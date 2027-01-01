use super::*;
mod classify;
pub(super) use classify::{kind,summary,finished};
use std::io::{BufRead,BufReader,Seek,SeekFrom,Read};
pub(super) use history::files::Source;

#[derive(Default)]
pub(super) struct Stream{pub pos:u64,user:Option<(i64,String)>}
pub(super) struct Turn{pub at:i64,pub request:String,pub answer:String}
impl Turn{
    pub fn pair(&self)->Option<String>{
        if kind(&self.request,&self.answer).is_empty()||self.request.is_empty()||self.answer.is_empty()
            ||self.request.encode_utf16().count()<6&&self.answer.encode_utf16().count()<12{return None}
        Some(format!("사용자 요청 · {}\n작업 응답 · {}",self.request,self.answer))
    }
}
impl Stream{
    pub fn read(&mut self,src:&Source,token:&str,consume:impl FnMut(Option<Turn>)->bool)->Option<()>{
        self.read_with(src,token,|_,_|{},consume)
    }
    pub fn read_with(&mut self,src:&Source,token:&str,mut observe:impl FnMut(u64,&V),
        mut consume:impl FnMut(Option<Turn>)->bool)->Option<()>{
        let mut f=src.file()?;
        let len=f.metadata().ok()?.len();
        f.seek(SeekFrom::Start(self.pos)).ok()?;
        let mut input=BufReader::new(f.take(len.checked_sub(self.pos)?));
        let mut buf=vec![];
        let mut info=history::parse::Info::default();
        while self.pos<len{
            buf.clear();
            let n=(&mut input).take(8<<20).read_until(b'\n',&mut buf).ok()? as u64;
            if n==0{break}
            if buf.last()!=Some(&b'\n'){
                if self.pos+n==len{break}
                self.pos+=n+input.skip_until(b'\n').ok()? as u64;
                continue
            }
            self.pos+=n;
            let Ok(e)=serde_json::from_slice::<V>(&buf)else{continue};
            observe(self.pos,&e);
            let Some(row)=history::parse::event(src.agent,&e,&mut info,false,24000)else{continue};
            if row["role"]=="user"{
                self.user=chrono::DateTime::parse_from_rfc3339(text(&row["ts"])).ok()
                    .map(|t|(t.timestamp_millis(),text(&row["text"]).to_owned()));
                if !consume(None){break}
            }else if classify::finished(src.agent,&e){
                if let Some((at,request))=self.user.take(){
                    let answer=summary(text(&row["text"]),token);
                    if !consume(Some(Turn{at,request,answer})){break}
                }
            }
        }
        Some(())
    }
}
