use super::*;
use std::io::{Read,Seek,SeekFrom};

pub(super) enum Sample{Reset,Usage(Option<(u64,u64)>)}
fn sample(e:&V)->Option<Sample>{
    let p=&e["payload"];
    if e["type"]=="compacted"||e["type"]=="event_msg"&&p["type"]=="context_compacted"{
        return Some(Sample::Reset)
    }
    if e["type"]!="event_msg"||p["type"]!="token_count"{return None}
    let info=&p["info"];
    let used=info["last_token_usage"]["total_tokens"].as_u64();
    let limit=info["model_context_window"].as_u64().filter(|n|*n>0);
    Some(Sample::Usage(used.zip(limit)))
}
impl Batch{
    pub fn observe(&mut self,pos:u64,row:&V){
        if let Some(v)=sample(row){self.0.push((pos,v))}
    }
    // Only the current reading at attachment. Never replay old crossings.
    pub fn initial(src:&Source,pos:u64)->Self{
        Self(last(src,pos).into_iter().collect())
    }
}
fn last(src:&Source,len:u64)->Option<(u64,Sample)>{
    if src.agent!="codex"||len==0{return None}
    let mut file=src.file()?;
    let start=len.saturating_sub(256<<10);
    let mut pos=start;
    file.seek(SeekFrom::Start(pos)).ok()?;
    let mut buf=vec![];
    file.take(len-pos).read_to_end(&mut buf).ok()?;
    let mut latest=None;
    for line in buf.split_inclusive(|b|*b==b'\n'){
        let partial=pos==start&&start>0;
        pos+=line.len() as u64;
        if partial||!line.ends_with(b"\n"){continue}
        let head=String::from_utf8_lossy(&line[..line.len().min(512)]);
        if !head.contains("token_count")&&!head.contains("compacted"){continue}
        if let Ok(row)=serde_json::from_slice(line){
            if let Some(v)=sample(&row){latest=Some((pos,v))}
        }
    }
    latest
}
impl State{
    pub(super) fn observe(&mut self,samples:&[(u64,Sample)]){
        for (pos,event) in samples{
            if *pos<=self.pos{continue}
            self.pos=*pos;
            self.reset=matches!(event,Sample::Reset);
            self.latest=match event{
                Sample::Reset=>{self.latched=false;None}
                Sample::Usage(value)=>*value
            };
            if let Some((used,limit))=self.latest{
                let high=u128::from(used)*5>=u128::from(limit)*4;
                if high&&!self.latched{self.crossings=self.crossings.saturating_add(1)}
                self.latched=high;
            }
        }
    }
}
