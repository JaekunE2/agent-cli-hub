use super::*;
pub(super) fn info(cfg:&V,full:bool)->Result<V>{
    let p=cfg["port"].as_u64().ok_or(INVALID)? as u16;
    let base=text(&cfg["publicUrl"]);
    let key=auth::read()?;
    let local=format!("http://127.0.0.1:{p}");
    let login=if base.is_empty(){local.clone()}else{base.to_owned()};
    let db=tasks::get()?;
    let mut result=json!({"ok":true,"port":p,"host":"127.0.0.1","publicUrl":base,"main":true,
        "publicMode":cfg["publicMode"].as_str().unwrap_or("auto"),"standardPort":tasks::interval(&V::Null,base)==300,
        "loginUser":data("login.json")?["user"].as_str().unwrap_or(""),"loginUrl":format!("{login}/login"),
        "local":format!("{local}/{key}"),"address":if base.is_empty(){String::new()}else{format!("{base}/{key}")},
        "visits":db["visits"],"listening":active(p),"nextPollSeconds":tasks::interval(&db,base)});
    if full{
        result["nativeAndroid"]=(cfg["android"].is_object()&&cfg["android"]["enabled"]!=false).into();
        result["items"]=rows(&db["items"]).iter().rev().cloned().collect();
        result["statuses"]=json!(tasks::STATUSES);
        result["files"]=files::list(None,None)?.into();
        result["sessions"]=share::info(cfg)?;
    }
    Ok(result)
}
pub(super) async fn configure(h:&Hub,b:&V)->Result<V>{
    let f=file("override.json")?;
    let previous=f.read()?;
    let mut cfg=previous.clone().unwrap_or_else(||json!({}));
    if !cfg.is_object(){return Err(IO)}
    if b["reset"]==true{cfg=json!({"port":7792})}
    else{
        if let Some(v)=b.get("publicUrl"){cfg["publicUrl"]=settings::url(v.as_str().ok_or(INVALID)?)?.into()}
        if let Some(v)=b.get("port"){cfg["port"]=v.as_u64().ok_or(INVALID)?.into()}
        for k in ["stt","sttLang","python"]{
            if let Some(v)=b.get(k){
                if text(v).is_empty(){cfg.as_object_mut().unwrap().remove(k);}
                else{cfg[k]=clean(text(v),512).into()}
            }
        }
    }
    listen::bind(h,Some((f,previous,cfg))).await?;
    info(&settings::load()?,false)
}
