use super::*;
use std::collections::BTreeMap;

pub(super) fn collect(scope:&Scope,day:chrono::NaiveDate,token:&str,previous:Option<&V>)
 ->Result<(BTreeMap<String,String>,Vec<V>),String>{
    let dir=scope.dir.as_ref().ok_or(BAD)?;
    let mut ids=BTreeMap::new();
    let mut items=vec![];
    let offset=chrono::Duration::minutes(crate::local_time::offset().unwrap_or(0));
    let mut names=fs::read_dir(dir).map_err(|_|BAD)?.filter_map(|e|e.ok()?.file_name().into_string().ok())
        .filter(|id|notes::ID.is_match(id)).collect::<Vec<_>>();
    names.sort_unstable();
    for id in names{
        let at=usage::at(&id);
        let Some(utc)=chrono::DateTime::from_timestamp_millis(at)else{continue};
        if (utc.naive_utc()-offset).date()!=day{continue}
        let Ok(Some(bytes))=files::read(&dir.join(&id),65536)else{continue};
        let Ok(raw)=std::str::from_utf8(&bytes)else{continue};
        let revision=hash(raw);
        if previous.is_some_and(|v|v[&id]!=revision){continue}
        let (body,sid,g)=scope.links.parse(raw);
        if !scope.includes(sid,g)||!sid.is_empty()&&!scope.current(sid){continue}
        let value=body.split_once('\n').map_or(body,|(_,s)|s).trim();
        let (q,a)=value.split_once("\n작업 응답 · ").unwrap_or((value,""));
        let kind=decisions::classify(q.trim_start_matches("사용자 요청 · "),a);
        let safe=turns::summary(value,token);
        if safe.is_empty(){continue}
        let category=if decisions::state(kind){"결정"}
            else if ["해결","복구","수정했","fixed"].iter().any(|w|safe.contains(w)){"해결"}
            else if ["실패","오류","버그","장애","error","failed"].iter().any(|w|safe.contains(w)){"실패"}
            else{continue};
        items.push(json!({"category":category,"id":id,"session":sid,"at":at,"text":cut(&safe,240)}));
        ids.insert(id,revision);
        if items.len()>=256{break}
    }
    Ok((ids,items))
}
