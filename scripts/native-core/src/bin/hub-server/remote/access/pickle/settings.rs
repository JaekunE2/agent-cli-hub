use super::*;
fn base()->Result<V>{
    #[cfg(not(test))]let v=servers::config()?;
    #[cfg(test)]let v=json!({"pickle":{}});
    if v["pickle"]==false{return Err(DENY)}
    let mut cfg=v["pickle"].as_object().cloned().unwrap_or_default();
    let saved=data("relay-settings.json")?;
    for (key,field) in [("NOTIFY_SESSIONS","notifySessions"),("PORT","port"),("PUBLIC_URL","publicUrl"),("PUBLIC_MODE","publicMode"),("HOST","host"),
        ("SESSIONS","sessions"),("SESSION_CWD","sessionCwd"),("SHARE_ALL","shareAll"),("STT","stt"),("STT_LANG","sttLang")]{
        if let Some(val)=saved.get(format!("PICKLE_{key}")){
            cfg.insert(field.into(),val.clone());
        }
    }
    Ok(V::Object(cfg))
}
pub(super) fn url(s:&str)->Result<String>{
    let s=s.trim().trim_end_matches('/');
    if s.is_empty(){return Ok(String::new())}
    let u=reqwest::Url::parse(s).map_err(|_|INVALID)?;
    let local=matches!(u.host_str(),Some("localhost"|"127.0.0.1"|"[::1]"));
    if u.scheme()!="https"&&!(local&&u.scheme()=="http")||u.query().is_some()||u.fragment().is_some()||
       !u.username().is_empty()||u.password().is_some()||u.host_str().is_none()||s.len()>1500{return Err(INVALID)}
    Ok(u.to_string().trim_end_matches('/').to_string())
}
pub(super) fn load()->Result<V>{
    let mut cfg=base()?;
    cfg.as_object_mut().unwrap().extend(data("override.json")?.as_object().unwrap().clone());
    let port=cfg["port"].as_u64().or_else(||text(&cfg["port"]).parse().ok()).unwrap_or(7792);
    if !(1024..=65535).contains(&port)||matches!(port,7777|7779|7795|7796){return Err(INVALID)}
    cfg["port"]=port.into();
    cfg["publicUrl"]=url(text(&cfg["publicUrl"]))?.into();
    if !matches!(text(&cfg["sessions"]),"ask"|"on"){cfg["sessions"]="off".into()}
    cfg["shareAll"]=(cfg["shareAll"]==true||matches!(text(&cfg["shareAll"]),"1"|"true"|"on"|"yes")).into();
    cfg["notifySessions"]=(cfg["notifySessions"]!=false&&!matches!(text(&cfg["notifySessions"]),"0"|"false"|"off"|"no")).into();
    Ok(cfg)
}
pub(super) fn enabled()->bool{
    let Ok(ref path)=root_path()else{return false};
    let configured=crate::settings::check(path,true).ok()==Some(true)||
        servers::config().is_ok_and(|v|v["pickle"].is_object());
    configured&&base().is_ok()
}
