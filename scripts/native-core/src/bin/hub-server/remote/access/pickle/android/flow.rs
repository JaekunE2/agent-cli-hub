use super::*;
mod plan;
mod routines;
mod perform;
#[cfg(test)]mod tests;
pub(super) async fn handle(h:&Hub,c:Bridge,m:&Method,op:&str,q:&Params,b:&V)->Result<Response>{
    if *h.stop.borrow(){return Err(IO)}
    let post=*m==Method::POST;
    if post&&matches!(op,"batch"|"jobs"){
        let mut body=b.clone();
        if guard::secret_text(&b.to_string()){return Err(DENY)}
        body["steps"]=plan::compile(&b["steps"])?.into();
        if op=="jobs"{return agent::schedule(h,c,body)}
        let _lease=lock::acquire(&c.d)?;
        let mut stop=h.stop.subscribe();
        return tokio::select!{
            _=stop.changed()=>Err(IO),
            out=tokio::time::timeout(Duration::from_secs(170),run(&c,&body))=>out.map_err(|_|BUSY)?.map(|v|respond(Ok(v)))
        }
    }
    if op.starts_with("routines"){return routines::handle(h,c,m,op,b)}
    match op.split('/').collect::<Vec<_>>().as_slice(){
        ["jobs"] if !post=>{
            let upstream=c.status("jobs").await?;
            Ok(respond(Ok(json!({"busy":upstream["busy"]==true||lock::busy(&c.d),"jobs":agent::jobs(&c)?}))))
        }
        ["jobs",id]|["jobs",id,"wait"] if !post=>{
            let mut params=q.clone();
            params.insert("id".into(),(*id).into());
            if op.ends_with("/wait"){params.insert("wait".into(),q.get("timeout").cloned().unwrap_or("60".into()));}
            agent::handle(h,c,m,"status",&params,&V::Null).await
        }
        ["jobs",id,"stop"] if post=>agent::handle(h,c,m,"stop",q,&json!({"id":id})).await,
        _=>Err(ABSENT)
    }
}
pub(super) async fn run(c:&Bridge,b:&V)->Result<V>{
    let delay=b["delay_ms"].as_u64().unwrap_or(400).min(3000);
    let mut done=vec![];
    for step in rows(&b["steps"]){
        let op=text(&step["op"]);
        let started=Instant::now();
        perform::action(c,op,&step["args"]).await?;
        done.push(json!({"ok":true,"op":op,"ms":started.elapsed().as_millis() as u64}));
        tokio::time::sleep(Duration::from_millis(delay)).await
    }
    let last=match text(&b["final"]){
        "none"=>V::Null,"info"=>c.status("info").await?,"web"=>c.observe("web").await?,_=>c.ui().await?
    };
    Ok(json!({"ok":true,"steps":done,"final":last}))
}
