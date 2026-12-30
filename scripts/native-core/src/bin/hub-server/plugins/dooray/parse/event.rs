use super::*;
pub(super) fn one(c:&V,e:&V,name:&str,only_mine:bool)->Option<V>{
    let me=text(&c["me"]);
    let title=clean(&e["subject"],500);
    let tag=TAG.captures(&title);
    let mine=(!me.is_empty()&&title.contains(&format!("[{me}]")))||
        matches!(text(&e["users"]["me"]["postUserType"]),"from"|"to");
    let other=tag.is_some_and(|v|&v[1]!=me&&&v[1]!="회의실");
    if title.is_empty()||if only_mine{!mine}else{other}{return None}
    let date=text(&e["startedAt"]).get(..10)?;
    if chrono::NaiveDate::parse_from_str(date,"%Y-%m-%d").is_err(){return None}
    let time=|v:&V|{
        if e["wholeDayFlag"]==true{return None}
        let s=text(v).get(11..16)?;
        chrono::NaiveTime::parse_from_str(s,"%H:%M").ok().map(|_|s.to_owned())
    };
    let id=key(&e["id"]);
    if id.is_empty(){return None}
    let place=clean(&e["location"],160);
    let note=if place.is_empty(){name.to_string()}else{format!("{name} · {place}")};
    let link=source::url(text(&c["base"])).ok().and_then(|u|u.join("/calendar").ok()).map(|u|u.to_string());
    Some(json!({"kind":"dooray","id":format!("d:{id}"),"title":title,"date":date,
        "time":time(&e["startedAt"]),"end":time(&e["endedAt"]),"note":note,"link":link}))
}
