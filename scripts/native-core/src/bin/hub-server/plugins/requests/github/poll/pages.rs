use super::*;
pub(super) async fn get(h:&Hub,opt:&V,http:&fetch::Client,since:&str,notes:bool,changed:&mut Vec<V>)->Result<Option<String>>{
    let mut query="state=open".to_string();
    if !since.is_empty(){
        chrono::DateTime::parse_from_rfc3339(since).map_err(|_|BAD)?;
        let since=percent_encoding::utf8_percent_encode(since,percent_encoding::NON_ALPHANUMERIC);
        query=if notes{format!("since={since}")}else{format!("state=all&since={since}")};
    }
    let prefix=if notes{"/comments"}else{""};
    let mut bound=None;
    for page in 1..=5{
        let path=format!("{prefix}?{query}&sort=updated&direction=asc&per_page=100&page={page}");
        let body=http.call("GET",&path,None).await?;
        let batch=rows(&body);
        let done=batch.len()<100;
        if let Some(last)=batch.last(){
            let at=text(&last["updated_at"]);
            chrono::DateTime::parse_from_rfc3339(at).map_err(|_|ERROR)?;
            bound=Some(at.to_owned())
        }
        if batch.is_empty(){return Ok(None)}
        let (hub,opt)=(h.clone(),opt.clone());
        let ids=task(move||{
            let _guard=WRITE.lock().map_err(|_|IO)?;
            let cfg=config()?;
            if setting(&cfg)?!=opt{return Err(CONFLICT)}
            let (file,mut db)=load()?;
            let mut ids=vec![];
            for v in rows(&body){
                let id=if notes{ingest::note(&mut db,&opt,v)?}else{ingest::issue(&mut db,&cfg,&opt,v)?};
                if let Some(id)=id{ids.push(id)}
            }
            if !ids.is_empty()||!notes{save(&hub,&file,&db)?}
            Ok(ids)
        }).await?;
        changed.extend(ids);
        if done{return Ok(None)}
    }
    Ok(bound)
}
