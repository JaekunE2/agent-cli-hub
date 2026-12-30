use super::*;
pub(super) fn view(mut v:V,q:&Params)->Result<Response>{
    if q.get("q").is_some_and(|s|s.len()>250){return Err(INVALID)}
    let mut elements=rows(&v["elements"]).to_vec();
    if let Some(s)=q.get("q"){
        elements.retain(|item|s.split('|').any(|needle|text(&item["text"]).contains(needle)||text(&item["desc"]).contains(needle)));
    }
    let title=|e:&V|if text(&e["text"]).is_empty(){clean(text(&e["desc"]),150)}else{clean(text(&e["text"]),150)};
    if q.get("format").is_some_and(|t|t=="text"){
        let s=elements.iter().map(|e|format!("{} · {}",e["i"],title(e))).collect::<Vec<_>>().join("\n");
        return Ok(([("content-type","text/plain; charset=utf-8"),("cache-control","no-store")],s).into_response())
    }
    if q.get("compact").is_some_and(|v|v=="1"){
        elements=elements.iter().map(|e|json!({"i":e["i"],"t":title(e),"x":e["x"],"y":e["y"],
            "c":e["clickable"]==true,"e":e["editable"]==true})).collect()
    }
    v["elements"]=elements.into();
    Ok(respond(Ok(v)))
}
