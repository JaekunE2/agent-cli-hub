use super::*;
mod json_doc;

fn put(doc:&mut Doc,row:&V,token:&str){
    let body=crate::redaction::clean(text(&row["text"]),token);
    let ts=row["ts"].as_u64().or_else(||chrono::DateTime::parse_from_rfc3339(text(&row["ts"])).ok()
        .and_then(|v|u64::try_from(v.timestamp_millis()).ok())).unwrap_or_default();
    let item=Item{i:doc.count,user:row["role"]=="user",ts,body};
    doc.bytes+=item.body.len()+64;
    doc.items.push_back(item);
    doc.count+=1;
    while doc.bytes>4*1024*1024 {
        let Some(r)=doc.items.pop_front()else{break};
        doc.bytes-=r.body.len()+64;
        doc.truncated=true;
    }
}

pub(super) fn stamp(src:&Source)->Option<Stamp>{
    let m=src.file()?.metadata().ok()?;
    Some((m.modified().ok()?,m.created().unwrap_or(SystemTime::UNIX_EPOCH),m.len()))
}
pub(in crate::structured::search) fn scoped(src:&Source,token:&str,end:Instant)->Option<Doc>{
    let mut doc=Doc::default();
    let before=stamp(src)?;
    read(&mut doc,src,token,end,before,false)?;
    (stamp(src)?==before).then_some(doc)
}
pub(super) fn refresh(doc:&mut Doc,src:&Source,token:&str,end:Instant,stamp:Stamp)->Option<()>{
    read(doc,src,token,end,stamp,true)
}
fn read(doc:&mut Doc,src:&Source,token:&str,end:Instant,stamp:Stamp,_cache:bool)->Option<()>{
    if doc.stamp==Some(stamp)&&doc.path==src.path&&doc.complete{return Some(())}
    let mtime=stamp.0.duration_since(SystemTime::UNIX_EPOCH).ok()?.as_millis() as u64;
    let mut next=Doc{stamp:Some(stamp),mtime,path:src.path.clone(),agent:src.agent.into(),..Doc::default()};
    if matches!(src.agent,"structured"|"gemini"){
        json_doc::load(&mut next,src,token)?;
        next.complete=true;
        *doc=next;
        return Some(())
    }
    let mut reader=Reader::open(src)?;
    if reader.len()!=stamp.2{return None}
    #[cfg(windows)]
    if _cache&&!doc.restored&&doc.stamp.is_none()&&cache::restore(&mut next,src,stamp,token,&mut reader){
        *doc=next;
        return Some(())
    }
    let resume=!doc.restored&&doc.stamp.is_some_and(|old|old==stamp || old.0<=stamp.0&&old.1==stamp.1&&old.2<stamp.2);
    if resume && doc.path==src.path && !doc.boundary.is_empty() && reader.boundary(doc.offset)?==doc.boundary {
        doc.mtime=mtime;doc.stamp=Some(stamp);
    }else{*doc=next;}
    reader.seek(doc.offset)?;
    doc.complete=false;
    while reader.pos()<reader.len(){
        let (_,complete,row)=reader.next(&mut doc.info)?;
        if !complete && row.is_none(){doc.complete=true;break}
        if let Some(row)=row {put(doc,&row,token)}
        doc.offset=reader.pos();
        if Instant::now()>=end{break}
    }
    doc.complete|=doc.offset==reader.len();
    doc.boundary=reader.boundary(doc.offset)?;
    #[cfg(windows)]
    if _cache&&doc.complete&&doc.offset==stamp.2{cache::save(doc,src,stamp,token);}
    Some(())
}
