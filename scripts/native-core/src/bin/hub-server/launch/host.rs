use super::*;
pub(super) async fn ask(h:&Hub,query:V)->ResultV{
    let url=format!("http://127.0.0.1:{}/launch",h.host.port);
    let r=h.host.client.post(url).header("x-token",&h.auth.token).json(&query)
        .send().await.map_err(|_|uncertain())?;
    let status=r.status();
    let v=r.json::<V>().await.map_err(|_|uncertain())?;
    if !status.is_success(){
        if v["delivery"]=="not-sent"{return Err((status,Json(v)))}
        return Err(uncertain())
    }
    if v["missing"]==true{return Ok(V::Null)}
    if v["ok"]!=true||!v["id"].is_string()||!v["startedAt"].is_u64()||!v["exited"].is_null(){
        return Err(uncertain())
    }
    Ok(v)
}
pub(super) async fn replay(h:&Hub,stamp:&str,prior:&V)->ResultV{
    let mut row=ask(h,json!({"op":"lookup","stamp":stamp,"prior":prior})).await?;
    if row.is_null(){return Err(if prior.is_null(){error("DELIVERY_MISSING","세션 실행 기록이 없습니다.")}else{changed()})}
    if prior["recovered"]==true{row["recovered"]=true.into()}
    row["replayed"]=json!(true);
    row["existing"]=json!(true);
    Ok(row)
}
pub(super) async fn create(h:Hub,mut b:V,stamp:Option<String>,relay:bool)->ResultV{
    if h.stopping.load(std::sync::atomic::Ordering::SeqCst){return Err(changed())}
    if b.get("remoteHost").is_some(){
        if relay{return Err(forbidden())}
        return crate::remote::launch::open(&h,b,stamp).await
    }
    prepare::validate(&b,relay)?;
    if recovery::requested(&b)&&recovery::prove(&h,&mut b).await?{
        return crate::history::branches::recovery::open(&h,b,stamp,relay).await
    }
    let isolated=isolation::select(&h,&mut b).await?;
    let mut inherited_cwd=None;
    let sid=text(&b["resume"]);
    if !sid.is_empty()&&b["fork"]!=true{
        let found=ask(&h,json!({"op":"find","sid":sid,"agent":b["kind"],"account":prepare::account(&b)})).await?;
        if !found.is_null(){
            if b.get("folders").is_some(){return Err(error("FOLDERS_PENDING_RESTART","실행 중인 세션의 폴더 설정을 저장하고 다시 여세요."))}
            return Ok(found)
        }
        if !relay&&b.get("skipPermissions").is_none()&&b.get("folders").is_none()&&b["isolateWorktree"]!=true{
            let (rows,_)=h.host.display(&h.auth.token).await.map_err(|_|uncertain())?;
            if let Some(prior)=rows.iter().filter(|t|t["sessionId"]==sid&&t["agent"]==b["kind"])
                .max_by_key(|t|t["startedAt"].as_u64()){
                let account=prepare::account(&b);
                if prior["skipPermissions"]==true&&prior["cwd"]==b["cwd"]&&
                    prior["account"]["id"].as_str().unwrap_or("default")==if account.is_empty(){"default"}else{account}{
                    inherited_cwd=Some(prior["cwd"].clone());
                }
            }
        }
    }
    let mut parent=V::Null;
    if let Some(key)=prepare::parent(&b){
        let (rows,_)=h.host.display(&h.auth.token).await.map_err(|_|uncertain())?;
        parent=rows.into_iter().find(|t|t["id"]==key&&t["exited"].is_null()).ok_or_else(changed)?;
        if b.get("parentStartedAt").is_some_and(|n|*n!=parent["startedAt"]){return Err(changed())}
    }
    let prefs=if relay{None}else{crate::projects::options::launched(&b)};
    let port=h.port;
    let body=spawn_blocking(move||{
        let sid=text(&b["resume"]);
        if !relay&&!sid.is_empty()&&b["fork"]!=true&&b["isolateWorktree"]!=true&&b.get("folders").is_none()
            &&crate::workspace::remember::managed(text(&b["kind"]),sid){
            return prepare::managed_resume(&b,&parent,stamp,port)
        }
        if inherited_cwd.is_some(){b["skipPermissions"]=true.into()}
        let body=prepare::spec(&b,&parent,stamp,port)?;
        if inherited_cwd.is_some_and(|cwd|cwd!=body["cwd"]){return Err(changed())}
        Ok(body)
    }).await.map_err(|_|invalid())?
        .map_err(|(status,Json(mut reason))|{
            // No PTY start request has been sent. Release this reservation for a corrected retry.
            reason["delivery"]=json!("not-sent");
            (status,Json(reason))
        })?;
    let term=isolation::start(&h,body,isolated).await?;
    if let Some(value)=prefs.filter(|_|term["existing"]!=true){
        let _=spawn_blocking(move||crate::projects::options::remember(value)).await;
    }
    Ok(term)
}
// Serialize competing starts before taking the exclusive erase claim. The PTY
// host then reuses the running terminal. Receipt locks may already be held here.
static STARTS:[tokio::sync::Mutex<()>;64]=[const{tokio::sync::Mutex::const_new(())};64];
pub(crate) async fn start(h:&Hub,body:V)->ResultV{
    let _guard=if let Some(sid)=body["meta"]["sessionId"].as_str().filter(|id|!id.is_empty()){
        let key=digest(sid.as_bytes());
        let slot=usize::from_str_radix(&key[..2],16).unwrap()%STARTS.len();
        let start=STARTS[slot].lock().await;
        let claim=crate::sessions::erase::claim(sid).ok_or_else(changed)?;
        let id=sid.to_owned();
        if !spawn_blocking(move||crate::history::policy::read().is_some_and(|p|!p.hidden.contains(&id)))
            .await.unwrap_or(false){return Err(changed())}
        Some((claim,start))
    }else{None};
    if h.stopping.load(std::sync::atomic::Ordering::SeqCst){return Err(changed())}
    let plan=body["meta"]["workspaceFolders"].is_object().then(||body["meta"].clone());
    let mut out=ask(h,json!({"op":"start","term":body})).await?;
    if out.is_null(){return Err(uncertain())}
    if let Some(meta)=plan.filter(|_|out["existing"]!=true){
        let id=text(&out["id"]).to_owned();
        if !spawn_blocking(move||crate::workspace::remember::started(&meta,&id).is_ok()).await.unwrap_or(false){
            out["folderSettingsWarning"]=json!("터미널을 열었지만 폴더 설정이 변경되어 저장하지 않았습니다.");
        }
    }
    Ok(out)
}
