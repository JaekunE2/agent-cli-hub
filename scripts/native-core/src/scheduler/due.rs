use super::*;
fn parse(s:&V)->Result<i64>{
    chrono::DateTime::parse_from_rfc3339(text(s)).map(|d|d.timestamp_millis()).map_err(|_|"Invalid schedule timestamp")
}
pub fn collect(b:&V)->Result<V>{
    let now=number(&b["now"])?;
    let mut due=vec![];
    let mut updates=vec![];
    for (i,item) in rows(&b["items"]).iter().enumerate(){
        let t=&item["trigger"];
        if item["state"]!="active"||t["kind"]=="event"{continue}
        let cursor=parse(&item["nextRunAt"])?;
        if cursor>now{continue}
        let missed=slot(t,cursor,Some(now-60001),false)?;
        let latest=slot(t,cursor,Some(now),false)?;
        if missed.is_some()&&item["misfire"]=="run_once"{
            if let Some(at)=latest{due.push((at,text(&item["id"]),i,None))}
        }else{
            if let Some(at)=missed{due.push((at,text(&item["id"]),i,Some(cursor)))}
            let mut end=now;
            while let Some(at)=slot(t,cursor.max(now-60000),Some(end),false)?{
                due.push((at,text(&item["id"]),i,None));
                end=at-1;
            }
        }
        let next=slot(t,now,None,true)?.ok_or("No occurrence")?;
        updates.push(json!([i,iso(next)?,latest.map(iso).transpose()?]));
    }
    due.sort_by_key(|r|(r.0,r.1));
    Ok(json!({"due":due,"updates":updates}))
}
