use super::*;
fn minutes(s:&V)->Result<Option<u16>>{
    if s.is_null()||s==""{return Ok(None)}
    let (h,m)=text(s).split_once(':').ok_or(BAD)?;
    if !(1..=2).contains(&h.len())||m.len()!=2||!h.bytes().chain(m.bytes()).all(|b|b.is_ascii_digit()){return Err(BAD)}
    let h=h.parse::<u16>().map_err(|_|BAD)?;
    let m=m.parse::<u16>().map_err(|_|BAD)?;
    if h>23||m>59{return Err(BAD)}
    Ok(Some(h*60+m))
}
pub(super) fn change(b:&V,delete:bool)->Result<V>{
    let f=File::open(path("events","calendar.json")?).map_err(|_|IO)?;
    let mut data=f.read().map_err(|_|IO)?.unwrap_or_else(||json!({"events":[]}));
    let events=data["events"].as_array_mut().ok_or(IO)?;
    let e=if delete{b}else{&b["event"]};
    let id=text(&e["id"]);
    if id.len()>160||id.chars().any(char::is_control){return Err(BAD)}
    let index=events.iter().position(|v|v["id"]==id);
    let mut out=json!({"ok":true});
    if delete{
        if id.is_empty(){return Err(BAD)}
        events.remove(index.ok_or(CONFLICT)?);
    }else{
        let title=text(&e["title"]).trim();
        let d=text(&e["date"]);
        let end=text(&e["endDate"]);
        let start=minutes(&e["time"])?;
        let stop=minutes(&e["end"])?;
        if title.is_empty()||title.len()>4000||!date(d)||text(&e["note"]).len()>65536||
            stop.is_some_and(|v|start.is_none_or(|s|v<=s))||
            !end.is_empty()&&(start.is_some()||!date(end)||end<d||end>="9999-12-31"){return Err(BAD)}
        let id=if id.is_empty(){format!("ev-{}",&crate::auth::random().map_err(|_|IO)?[..10])}else{id.to_owned()};
        let mut row=json!({"id":id,"title":title,"date":d,"note":text(&e["note"]),
            "updated":chrono::Utc::now().to_rfc3339()});
        for k in ["time","end","endDate"]{row[k]=if text(&e[k]).is_empty(){V::Null}else{e[k].clone()}}
        if let Some(i)=index{
            events[i].as_object_mut().ok_or(IO)?.extend(row.as_object().unwrap().clone());
        }else{events.push(row.clone())}
        out["event"]=row;
    }
    f.save(&data).map_err(|e|e.0)?;
    Ok(out)
}
