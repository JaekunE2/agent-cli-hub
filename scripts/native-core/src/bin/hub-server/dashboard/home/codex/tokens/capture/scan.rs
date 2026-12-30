use super::*;
use crate::history::{files::Source,reader::Reader};
use std::io::{BufRead,BufReader,Read,Seek,SeekFrom};
const MAX:u64=2*1024*1024;
fn relevant(line:&[u8])->bool{
    selected_line(&String::from_utf8_lossy(&line[..line.len().min(320)]))
}
fn selected_line(head:&str)->bool{
    ["session_meta","turn_context","task_started","model_reroute","token_count","turn_aborted","task_complete"]
        .iter().any(|k|head.contains(k))
}
mod partial;
pub(super) use partial::Queue;
// Save durable numeric cursors only at confirmed boundaries. Never read more than this batch permits.
pub(super) fn read(src:&Source,prior:&V,budget:&mut u64,first:i64,queue:&mut Queue)->Option<(Option<V>,bool)>{
    let mut verifier=Reader::open(src)?;
    let mut input=BufReader::with_capacity(65536,src.file()?);
    let (mut pos,mut c,mut skip)=partial::resume(queue,&src.id,prior,&mut verifier)?;
    if pos==verifier.len(){return None}
    input.seek(SeekFrom::Start(pos)).ok()?;
    let mut buf=vec![];
    let mut saved=None;
    let mut more=false;
    while pos<verifier.len(){
        let limit=MAX.min(verifier.len()-pos);
        if limit>*budget{more=true;break}
        buf.clear();
        let n=(&mut input).take(limit).read_until(b'\n',&mut buf).ok()? as u64;
        if n==0{return None}
        *budget-=n;
        if !buf.ends_with(b"\n"){
            if n<MAX{break}
            skip=true;
            pos+=n;
            continue
        }
        pos+=n;
        if std::mem::take(&mut skip)||!relevant(&buf){
            if c.pending.is_empty(){
                if let Some((offset,_))=&mut saved{*offset=pos}else{saved=Some((pos,c.clone()))}
            }
            continue
        }
        let Ok(v)=serde_json::from_slice::<V>(&buf)else{continue};
        if v["type"]=="session_meta"&&v["payload"]["id"]!=src.id&&v["payload"]["session_id"]!=src.id{return None}
        c.observe(&v);
        if first>0&&c.pending.last().is_some_and(|(_,e)|e.at<first){c.pending.pop();}
        if c.pending.is_empty(){saved=Some((pos,c.clone()))}
    }
    if (more||skip||!c.pending.is_empty())&&pos>0{
        partial::pause(queue,&src.id,c,pos,skip,&mut verifier)?;
    }
    let next=if let Some((offset,cursor))=saved{
        Some(json!({"offset":offset,"boundary":verifier.boundary(offset)?,"cursor":cursor}))
    }else{None};
    Some((next,more))
}
