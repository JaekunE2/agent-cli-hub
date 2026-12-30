use super::*;
pub(super) async fn review(h:&Hub,target:&Target,q:&V,b:&V)->Result<V>{
    let t=target;
    if b["action"]=="unwatch"{return watch::reviews(t,b,V::Null).await}
    let s=site::load(&t.cwd,false).await.ok_or_else(||error(BAD))?;
    let _lease=claim(&s)?;
    let op=text(&b["action"]);
    if matches!(op,"inspect"|"watch"){
        let out=action::inspect(&s,&h.auth.token).await.map_err(error)?;
        if target::select(h,true,q,false).await?!=*target{return Err(stale())}
        return watch::reviews(t,b,out).await
    }
    if b["branch"]!=s.branch||b["base"]!=s.base||b["commit"]!=s.head||
        !site::clean(&s).await||t.project["archivedAt"].as_u64().unwrap_or(0)>0{return Err(stale())}
    if op=="create"{
        let (title,base)=(text(&b["title"]).trim(),text(&b["target"]).trim());
        action::validate(title,base,"",&s,&h.auth.token).map_err(error)?;
        if target::select(h,true,q,false).await?!=*target{return Err(stale())}
        let r=action::publish(&s,title,base,"",true).await.map_err(error)?;
        return Ok(json!({"base":s.base,"branch":s.branch,"commit":s.head,"ref":r,"lab":s.lab}))
    }
    if op!="register"{return Err(bad())}
    let data=action::inspect(&s,&h.auth.token).await.map_err(error)?;
    if target::select(h,true,q,false).await?!=*target||data["ref"]["number"]!=b["number"]||
        data["ref"]["commit"]!=s.head||data["commit"]!=s.head{return Err(stale())}
    let note=rows(&data["notes"]).iter().find(|v|v["id"]==b["noteId"]&&
        v["text"]==b["text"]&&v["stale"]==false).ok_or_else(stale)?.clone();
    let hub=h.clone();
    let p=t.project.clone();
    spawn_blocking(move||action::register(&hub,&p,&data,&note)).await.map_err(|_|stale())?.map_err(error)
}
