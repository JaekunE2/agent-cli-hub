use super::*;
use crate::chat::console;
mod lines;
async fn exclusions()->Option<HashSet<String>>{
    spawn_blocking(||{
        let mut h=policy::read()?.hidden;
        h.extend(policy::archived()?);
        Some(h)
    }).await.ok()?
}
pub(super) async fn find(h:&Hub,q:&Params)->(Vec<V>,bool){
    if !q.get("screens").is_some_and(|s|s=="1"){return (vec![],true)}
    let Ok(f)=Filter::parse(q)else{return (vec![],true)};
    if !f.session.is_empty()||f.pattern.is_none()&&f.terms.is_empty(){return (vec![],true)}
    let mut rows=vec![];
    let done=tokio::time::timeout(Duration::from_millis(400),async{
        let (terms,_)=h.host.display(&h.auth.token).await.ok()?;
        let blocked=exclusions().await?;
        let mut jobs=tokio::task::JoinSet::new();
        let f=Arc::new(f);
        let mut seen=HashSet::new();
        let mut selected:Vec<_>=terms.into_iter().filter(|t|console::eligible(t)&&t["remoteRun"]!=true&&
            !blocked.contains(text(&t["sessionId"]))&&(f.agent.is_empty()||t["agent"]==f.agent)&&
            text(&t["cwd"]).to_lowercase().contains(&f.cwd)&&seen.insert(t["pid"].as_u64())).collect();
        selected.sort_by_key(|t|std::cmp::Reverse(t["lastOutputAt"].as_u64()));
        for t in selected{
            if jobs.len()>=3{if let Some(Ok(Some(hit)))=jobs.join_next().await{rows.push(hit)}}
            let (h,f)=(h.clone(),f.clone());
            jobs.spawn(async move{
                let (code,Json(v))=console::bound(h.clone(),&t,true).await;
                if !code.is_success(){return None}
                spawn_blocking(move||lines::select(&v,&t,&f,&h.auth.token)).await.ok()?
            });
        }
        while let Some(r)=jobs.join_next().await{if let Ok(Some(row))=r{rows.push(row)}}
        Some(())
    }).await.ok().flatten().is_some();
    if rows.is_empty(){return (vec![],done)}
    let Some(blocked)=exclusions().await else{return (vec![],false)};
    rows.retain(|(id,_)|!blocked.contains(id));
    rows.sort_by_key(|(_,v)|v["id"].as_u64());
    (rows.into_iter().map(|(_,v)|v).collect(),done)
}

