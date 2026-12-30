use super::*;
pub(in super::super) fn existing(h:&Hub,key:&str)->Result<Option<V>>{
    let list=load(&file(KEY)?)?;
    let Some(j)=list.iter().find(|j|j["key"]==key)else{return Ok(None)};
    Ok(Some(reply(h,j)?))
}
pub(in super::super) fn reply(h:&Hub,j:&V)->Result<V>{
    if !j["termId"].is_string(){return Err(CHANGED)}
    let d=db()?;
    let list=live(h)?;
    let term=list.iter().find(|t|matches(t,j)).ok_or(MISSING_TERM)?;
    if !permitted(&d,term){return Err(DENIED)}
    let mut result=json!({"ok":true,"deduplicated":true,"term":execute::info(term),"job":view::summary(j,term)});
    crate::library::remote::redact(&mut result,&h.auth.token);
    Ok(result)
}
pub(in super::super) fn all(h:&Hub,b:&V)->Result<V>{
    let ids=text(&b["ids"]).split(',').filter(|s|!s.is_empty()).take(50).collect::<Vec<_>>();
    let keys=rows(&b["keys"]).iter().map(text).take(24).collect::<Vec<_>>();
    let d=db()?;
    let list=live(h)?;
    let mut jobs=vec![];
    for j in load(&file(KEY)?)?{
        if !ids.contains(&text(&j["id"]))&&!keys.contains(&text(&j["key"])){continue}
        if let Some(t)=list.iter().find(|t|matches(t,&j)&&permitted(&d,t)){
            let mut v=view::summary(&j,t);
            v["title"]=j["title"].clone();
            v["key"]=j["key"].clone();
            jobs.push(v)
        }
    }
    let mut out=json!({"ok":true,"jobs":jobs});
    crate::library::remote::redact(&mut out,&h.auth.token);
    Ok(out)
}
