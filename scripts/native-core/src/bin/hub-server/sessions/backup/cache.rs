use super::*;
use std::{collections::VecDeque,time::{Duration,SystemTime}};
const TTL:Duration=Duration::from_secs(300);
#[derive(PartialEq)]
pub(super) struct Key(PathBuf,u64,SystemTime,Option<SystemTime>);
impl Key{
    pub fn of(path:&Path,file:&fs::File)->Result<Self>{
        let m=file.metadata().map_err(|_|ERROR)?;
        Ok(Self(path.into(),m.len(),m.modified().map_err(|_|ERROR)?,m.created().ok()))
    }
}
#[derive(Default)]
pub(super) struct Window{
    pub compressed_sha256:[u8;32],
    rows:VecDeque<(V,usize)>,bytes:usize,end:usize,pub total:usize,pub skipped:usize
}
impl Window{
    pub fn add(&mut self,before:usize,role:&str,text:String){
        self.total+=1;
        if self.total>before{return}
        self.end=self.total;
        self.bytes+=text.len();
        self.rows.push_back((json!({"role":role,"text":text}),text.encode_utf16().count()));
        while self.bytes>4*1024*1024||self.rows.len()>4096{
            if let Some((p,_))=self.rows.pop_front(){self.bytes-=super::text(&p["text"]).len()}
        }
    }
    pub fn page(&self,id:&str,before:usize)->Option<V>{
        let end=before.min(self.total);
        let n=end.checked_sub(self.end-self.rows.len())?;
        if end>self.end{return None}
        let mut out=vec![];
        let mut len=0;
        for (msg,chars) in self.rows.range(..n).rev().take(60){
            len+=chars;
            if len>262144{break}
            out.push(msg);
        }
        if len<=262144&&n<end.min(60){return None}
        out.reverse();
        Some(json!({"id":id,"rows":out,"total":self.total,"skipped":self.skipped,"before":end-out.len()}))
    }
}
static SLOT:Mutex<Option<(Key,Window,Instant)>>=Mutex::new(None);
pub(super) fn get(key:&Key,id:&str,before:usize)->Option<(V,[u8;32])>{
    let mut slot=SLOT.lock().ok()?;
    let (k,w,at)=slot.as_mut()?;
    if k!=key||at.elapsed()>=TTL{return None}
    *at=Instant::now();
    Some((w.page(id,before)?,w.compressed_sha256))
}
pub(super) fn clear(){if let Ok(mut slot)=SLOT.lock(){*slot=None}}
pub(super) fn put(key:Key,w:Window){
    let Ok(mut slot)=SLOT.lock()else{return};
    let start=slot.is_none();
    *slot=Some((key,w,Instant::now()));
    if start{tokio::spawn(async{
        let mut delay=TTL;
        loop{
            tokio::time::sleep(delay).await;
            let Ok(mut s)=SLOT.lock()else{return};
            let Some((_,_,at))=&*s else{return};
            if at.elapsed()>=TTL{*s=None;return}
            delay=TTL.saturating_sub(at.elapsed());
        }
    });}
}
