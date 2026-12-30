use super::*;
pub(super) fn load(f:&File)->Result<V>{
    let cwd=base()?.parent().and_then(Path::parent).ok_or(IO)?.to_owned();
    let mut v=f.read()?.unwrap_or_else(||json!({"mode":"ask","cwd":cwd,"seq":0,"grants":[],"reqs":[]}));
    if !v["grants"].is_array()||!v["reqs"].is_array()||!matches!(text(&v["mode"]),"on"|"ask"|"off"){return Err(IO)}
    for q in v["reqs"].as_array_mut().ok_or(IO)?{
        if q["status"]=="pending"&&chrono::DateTime::parse_from_rfc3339(text(&q["createdAt"])).ok()
            .is_none_or(|t|!(0..86400000).contains(&(now()as i64-t.timestamp_millis()))){q["status"]="expired".into()}
    }
    Ok(v)
}
pub(super) fn grant(v:&mut V,t:&V,by:&str,req:&V)->Result<()>{
    let a=v["grants"].as_array_mut().ok_or(IO)?;
    a.retain(|r|r["term"]!=label(t));
    let mut g=binding(t);
    g["by"]=by.into();
    g["title"]=t["title"].clone();
    g["at"]=iso().into();
    g["req"]=req.clone();
    a.push(g);
    if a.len()>30{a.remove(0);}
    Ok(())
}
pub(super) fn admin(h:&Hub,op:&str,b:&V)->Result<V>{
    let mut out=match op{
        "sessions"=>db()?,
        "sessions/mode"=>transaction(|d|{
            if let Some(m)=b.get("mode"){
                if !matches!(text(m),"ask"|"on"|"off"){return Err(INVALID)}
                d["mode"]=m.clone();
            }
            if !text(&b["cwd"]).trim().is_empty(){d["cwd"]=json!(query::folder(text(&b["cwd"]))?)}
            Ok(d.clone())
        })?,
        _=>{
            let term=query::term(&b["term"])?;
            let current=if b["on"]!=false{Some(live(h)?.into_iter().find(|t|id(t)==term).ok_or(MISSING_TERM)?)}else{None};
            transaction(|d|{
                if let Some(t)=current{grant(d,&t,"user",&V::Null)?}else{
                    d["grants"].as_array_mut().ok_or(IO)?.retain(|g|g["term"]!=format!("t:{term}"))
                }
                Ok(d.clone())
            })?
        }
    };
    if let Ok(list)=live(h){out["grants"].as_array_mut().ok_or(IO)?.retain(|g|list.iter().any(|t|matches(t,g)))}
    out["bridge"]=bridge::info();
    out["ok"]=true.into();
    Ok(out)
}
