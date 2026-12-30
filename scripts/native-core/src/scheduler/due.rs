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
        let held_active=item["held"]==true&&item.get("holdUntil").and_then(|v|parse(v).ok()).is_none_or(|u|u>now);
        if held_active{
            let latest=slot(t,cursor,Some(now),false)?;
            let next=slot(t,now,None,true)?.ok_or("No occurrence")?;
            updates.push(json!([i,iso(next)?,latest.map(iso).transpose()?]));
            continue
        }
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

#[cfg(test)]
mod tests{
    use super::collect;
    use serde_json::json;

    #[test]
    fn collect_skips_held_and_runs_after_expiry(){
        let now=chrono::DateTime::parse_from_rfc3339("2026-12-30T10:15:00.000Z").unwrap().timestamp_millis();
        let trigger=json!({"kind":"interval","everyMinutes":10,"anchorAt":"2026-12-30T10:00:00.000Z"});
        let res=collect(&json!({
            "now":now,
            "items":[
                {"id":"held-active","state":"active","held":true,"holdUntil":"2026-12-30T11:00:00.000Z","trigger":trigger,"nextRunAt":"2026-12-30T10:10:00.000Z"},
                {"id":"held-expired","state":"active","held":true,"holdUntil":"2026-12-30T10:15:00.000Z","trigger":trigger,"nextRunAt":"2026-12-30T10:10:00.000Z"}
            ]
        })).unwrap();
        let due=res["due"].as_array().unwrap();
        assert_eq!(due.len(),1);
        assert_eq!(due[0][1],"held-expired");
        let updates=res["updates"].as_array().unwrap();
        assert_eq!(updates.len(),2);
        assert_eq!(updates[0][1],"2026-12-30T10:20:00.000Z");
        assert_eq!(updates[1][1],"2026-12-30T10:20:00.000Z");
    }
}
