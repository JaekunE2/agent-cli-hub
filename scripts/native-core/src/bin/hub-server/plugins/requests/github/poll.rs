use super::*;
mod pages;

pub(in crate::plugins::requests) async fn run(h:Hub,manual:bool)->Result<V>{
    let allowed=if manual{h.port==7777||crate::instance::enabled(h.port,"CCD_WATCHDOG")}else{crate::instance::enabled(h.port,"CCD_WATCHDOG")};
    if !allowed{return Err(DENIED)}
    let _access=ACCESS.try_lock().map_err(|_|CONFLICT)?;
    let (opt,since)=task(||{
        let opt=setting(&config()?)?;
        let db=load()?.1;
        let since=text(&saved(&db,&opt)["since"]).to_string();
        Ok((opt,since))
    }).await?;
    let client=fetch::Client::open(&opt,manual).await;
    let before=chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs,true);
    let mut changes=vec![];
    let outcome=async{
        let mut bound=before;
        for notes in [false,true]{
            if notes&&since.is_empty(){break}
            let max=pages::get(&h,&opt,&client,&since,notes,&mut changes).await?;
            if let Some(end)=max{bound=bound.min(end)}
        }
        Ok::<_,Failure>(bound)
    }.await;
    task(move||{
        let _guard=WRITE.lock().map_err(|_|IO)?;
        let cfg=config()?;
        if setting(&cfg)?!=opt{return Err(CONFLICT)}
        let (file,mut db)=load()?;
        let mut old=saved(&db,&opt).clone();
        if old.is_null(){old=json!({})}
        if !old.is_object(){return Err(IO)}
        old["repo"]=opt["repo"].clone();
        match outcome{
            Ok(end)=>{
                old["since"]=json!(end);
                old["lastPoll"]=json!(now());
                old["error"]=V::Null;
            },
            Err(e)=>old["error"]=json!(e.1)
        }
        db["github"]=old;
        save(&h,&file,&db)?;
        Ok(json!({"ok":db["github"]["error"].is_null(),"changed":changes,
            "error":db["github"]["error"],"github":info(&cfg,&db)}))
    }).await
}
