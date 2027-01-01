use super::*;

// Read at most one tail block, sharing the same read as Claude's custom title.
pub(super) fn sample(src:&Source,r:&mut Reader,info:&mut Info){
    info.sample_len=r.len();
    let start=r.len().saturating_sub(65536);
    let Some(data)=r.evidence(start,(r.len()-start)as usize)else{return};
    if info.declared_id.as_ref().is_none_or(|id|id==&src.id){
        info.model=super::super::model::latest(src,data,start!=0);
    }
    if src.agent=="claude"{parse::title::sample(info,data,start!=0)}
    let marker=if src.agent=="agy"{"\"USER_INPUT\""}else{"\"user\""};
    let mut rows=data.split(|b|*b==b'\n');
    if start!=0{rows.next();}
    for line in rows.rev(){
        if !std::str::from_utf8(line).is_ok_and(|s|s.contains(marker)){continue}
        let Some(v)=parse::row(src.agent,line,&mut Info::default(),false)else{continue};
        if v["role"]!="user"{continue}
        let ts=&v["ts"];
        info.last_user_at=ts.as_u64().or_else(||chrono::DateTime::parse_from_rfc3339(ts.as_str()?).ok()
            .and_then(|t|u64::try_from(t.timestamp_millis()).ok())).filter(|n|*n>0);
        break
    }
}
