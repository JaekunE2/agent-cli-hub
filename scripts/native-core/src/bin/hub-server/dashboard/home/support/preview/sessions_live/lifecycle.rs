use super::*;
pub(in super::super) async fn open(scope:scope::Scope,b:V,slot:Permit)->Result<V>{
    let id=reports::id()?;
    let lease=reports::id()?;
    let mut player=Player::open(scope,&b).await?;
    let response=async{
        if b["record"]==true{player.record().await?}
        player.show().await?;
        player.frame().await
    }.await;
    let mut frame=match response{Ok(v)=>v,Err(e)=>{player.close().await;return Err(e)}};
    frame["id"]=json!(id);
    frame["lease"]=json!(lease);
    frame["entry"]=json!(player.entry);
    frame["record"]=json!(b["record"]==true);
    frame["dynamic"]=json!(player.worker.is_some());
    frame["port"]=player.worker.as_ref().map_or_else(||json!(""),|w|json!(w.port));
    let run=Arc::new(Async::new(Some(Live{player,scope:b,lease,touched:Instant::now(),detached:false,_permit:slot})));
    RUNS.lock().map_err(|_|IO)?.insert(id.clone(),run.clone());
    tokio::spawn(async move{
        let ttl=Duration::from_secs(600);
        let mut left=ttl;
        loop{
            tokio::time::sleep(left).await;
            let mut guard=run.lock().await;
            let Some(row)=guard.as_ref()else{break};
            left=ttl.saturating_sub(row.touched.elapsed());
            if left.is_zero(){let _=end(&id,&mut guard).await;break}
        }
    });
    Ok(frame)
}
pub(in super::super) fn history(keys:&[String],reply:&mut V){
    let Ok(runs)=RUNS.lock()else{return};
    let mut list=vec![];
    for (id,run) in runs.iter(){
        let Ok(guard)=run.try_lock()else{continue};
        let Some(row)=guard.as_ref()else{continue};
        if row.disconnected()&&row.scope["candidate"].is_null()&&keys.contains(&row.player.key){
            list.push(json!({"id":id,"entry":row.player.entry}))
        }
    }
    reply["resumable"]=V::Array(list);
    execute::active(keys,reply)
}
