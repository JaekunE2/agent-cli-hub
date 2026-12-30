use super::*;
fn valid_row(v:&V,parent:&str,id:&str)->bool{
    v["sessionId"].as_str().is_none_or(|s|s==parent)&&v["agentId"].as_str().is_none_or(|s|s==id)
}
fn at(row:&V)->i64{
    chrono::DateTime::parse_from_rfc3339(text(&row["timestamp"])).map_or(0,|d|d.timestamp_millis())
}
pub(super) fn matches(bytes:&[u8],parent:&str,id:&str,prompt:&str,start:i64)->bool{
    for line in bytes.split(|b|*b==b'\n'){
        let Ok(v)=serde_json::from_slice::<V>(line)else{continue};
        if !valid_row(&v,parent,id){return false}
        if v["type"]=="user"{
            let ts=at(&v);
            return (ts==0||ts>=start.saturating_sub(2000))&&
                crate::history::parse::content(&v["message"]["content"])==prompt
        }
    }
    false
}
pub(super) fn tail(mut f:fs::File,parent:&str,id:&str,remote:bool)->Option<Vec<V>>{
    let total=f.metadata().ok()?.len();
    let mut pos=total.saturating_sub(1024*1024);
    f.seek(SeekFrom::Start(pos)).ok()?;
    let mut data=BufReader::new(f.take(total-pos));
    if pos!=0{pos+=data.skip_until(b'\n').ok()? as u64}
    let mut events=std::collections::VecDeque::new();
    let mut buf=vec![];
    while pos<total{
        buf.clear();
        let n=data.read_until(b'\n',&mut buf).ok()?;
        if !buf.ends_with(b"\n"){break}
        pos+=n as u64;
        let Ok(row)=serde_json::from_slice::<V>(&buf)else{continue};
        if !valid_row(&row,parent,id){return None}
        if !matches!(text(&row["type"]),"user"|"assistant"){continue}
        let msg=crate::history::parse::content(&row["message"]["content"]);
        if msg.trim().is_empty(){continue}
        let msg=msg.chars().take(4000).collect::<String>();
        let safe=if remote{detail::clean(&msg)}else{crate::redaction::clean(&msg,"")};
        if events.len()>=100{events.pop_front();}
        events.push_back(json!({"id":pos.to_string(),"ts":at(&row),"type":row["type"],"text":safe}));
    }
    Some(events.into())
}
