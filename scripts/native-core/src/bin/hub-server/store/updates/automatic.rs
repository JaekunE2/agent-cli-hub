use super::*;
pub(super) async fn run(store:V,db:V,entries:HashMap<String,V>)->Reply{
    let mut changed=false;
    for app in state::installed(&store){
        let id=text(&app["id"]);
        let src=&app["storeSource"];
        let item=&db["apps"][id];
        if !eligible(item,src){continue}
        // A stale "available" row can still be shown offline, never installed.
        let Some(entry)=entries.get(text(&src["key"]))else{continue};
        let digest=text(&item["available"]["digest"]).to_owned();
        let current=disk::get(FILE).await?;
        let state=&current["apps"][id];
        if !eligible(state,src)||state["available"]["digest"]!=digest{continue}
        changed=true;
        if let Err((_code,Json(err)))=package::automatic(entry.clone(),app.clone(),store["sources"].clone(),digest.clone()).await{
            let name=id.to_owned();
            let message=crate::redaction::clean(text(&err["error"]),"");
            let source=src.clone();
            disk::update(FILE,move|v|{
                let row=state::entry(v,&name)?;
                if eligible(row,&source)&&row["available"]["digest"]==digest{
                    row["autoError"]=json!({"at":now(),"error":message.chars().take(300).collect::<String>()});
                }
                Ok(())
            }).await?;
        }
    }
    if !changed{return Ok(Json(state::view(&store,&db)))}
    Ok(Json(state::view(&disk::load().await?,&disk::get(FILE).await?)))
}
