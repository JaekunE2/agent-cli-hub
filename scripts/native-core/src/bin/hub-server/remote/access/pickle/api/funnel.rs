use super::*;
pub(super) async fn call(h:&Hub,m:&Method,b:&V)->Result<V>{
    let op=if *m==Method::GET{"status"}else{b.get("action").map(text).unwrap_or("on")};
    if !matches!(op,"status"|"on"|"off"){return Err(INVALID)}
    let cfg=settings::load()?;
    if cfg["port"]!=7792{return Err((Code::CONFLICT,"공유 게이트웨이는 피클 포트 7792를 사용합니다."))}
    if op=="on"&&!active(7792){listen::bind(h,None).await?}
    let state=manage::funnel(h,op).await?;
    let url=text(&state["url"]);
    let blocked=state["blocked"]==true;
    let active=state["active"]==true&&state["ready"]==true&&!blocked;
    if op=="on"&&!active{return Err(COLLISION)}
    let target=if active{url}else{""};
    let mut info=if op=="on"||op=="off"&&cfg["publicUrl"]==url{
        panel::configure(h,&json!({"publicUrl":target})).await?
    }else{panel::info(&cfg,false)?};
    info["active"]=active.into();
    info["alreadyExisted"]=state["alreadyExisted"].clone();
    info["blocked"]=blocked.into();
    info["existingUrl"]=target.into();
    info["dnsName"]=url.trim_start_matches("https://").trim_end_matches("/pickle").into();
    info["usedPorts"]=if active||blocked{json!([443])}else{json!([])};
    if !active&&!blocked{info["nextPort"]=443.into()}
    Ok(info)
}
