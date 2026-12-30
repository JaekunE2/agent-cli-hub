use super::*;
mod select;
pub(super) fn groups()->Result<V>{
    #[cfg(not(test))]
    let f=File::open("session-groups.json")?;
    #[cfg(test)]
    let f=file("session-groups.json")?;
    Ok(f.read()?.unwrap_or_default())
}
pub(super) use select::target;
pub(super) fn term(v:&V)->Result<String>{
    let s=v.as_u64().map_or_else(||text(v).trim().trim_start_matches("t:").to_string(),|x|x.to_string());
    if !s.bytes().all(|x|x.is_ascii_digit())||s.is_empty()||s.len()>16{return Err(INVALID)}
    Ok(s)
}
pub(super) fn folder(s:&str)->Result<PathBuf>{
    let p=files::absolute(s).map_err(|_|INVALID)?;
    if p.parent().is_none()||!files::directory(&p).unwrap_or(false)||
        p.iter().any(|x|sensitive(x)){return Err(INVALID)}
    Ok(p)
}
fn sensitive(x:&std::ffi::OsStr)->bool{
    crate::remote::jobs::transfer::sensitive(&x.to_string_lossy().to_ascii_lowercase())
}
pub(super) fn screen(h:&Hub,t:&V,n:u64)->Result<String>{
    let mut q=HashMap::from([("id".into(),id(t)),("expectedStartedAt".into(),t["startedAt"].to_string()),
        ("lines".into(),n.clamp(10,120).to_string())]);
    if let Some(s)=t["sessionId"].as_str().filter(|s|!s.is_empty()){q.insert("expectedSessionId".into(),s.into());}
    let (code,Json(v))=Handle::current().block_on(crate::read::screen(State(h.clone()),Query(q)));
    if !code.is_success()||!v["lines"].is_array(){return Err(MISSING_TERM)}
    let s=rows(&v["lines"]).iter().map(text).collect::<Vec<_>>().join("\n");
    let s=s.trim();
    let offset=s.chars().count().saturating_sub(4000);
    let mut out=V::String(s.chars().skip(offset).collect());
    crate::library::remote::redact(&mut out,&h.auth.token);
    crate::relay::redact(&mut out);
    Ok(text(&out).to_owned())
}
pub(super) fn read(h:&Hub,b:&V)->Result<V>{
    let t=target(&live(h)?,b)?.ok_or(MISSING_TERM)?;
    if !permitted(&db()?,&t){return Err(DENIED)}
    let body=screen(h,&t,b["lines"].as_u64().unwrap_or(40))?;
    if !permitted(&db()?,&t){return Err(DENIED)}
    Ok(json!({"ok":true,"term":execute::info(&t),"screen":body}))
}
