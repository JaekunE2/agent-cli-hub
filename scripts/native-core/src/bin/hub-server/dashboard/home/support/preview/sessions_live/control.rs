use super::*;
pub(super) mod manual;
pub(in super::super) async fn control(h:Hub,b:&V,terms:&[V])->Result<V>{
    let id=text(&b["id"]);
    let op=text(&b["op"]);
    let slot=RUNS.lock().map_err(|_|IO)?.get(id).cloned().ok_or(MISSING)?;
    let mut hold=slot.try_lock().map_err(|_|CONFLICT)?;
    let row=hold.as_mut().ok_or(MISSING)?;
    if op!="resume"&&b["lease"]!=row.lease{return Err(CONFLICT)}
    if op=="close"{let video=end(id,&mut hold).await?;return Ok(json!({"video":video}))}
    row.touched=if op=="resume"{row.touched}else{Instant::now()};
    if op=="detach"||op=="heartbeat"{
        row.detached=op=="detach";
        return Ok(json!({"ok":true}))
    }
    if op=="resume"{
        if !row.disconnected()||!row.scope["candidate"].is_null()||
            !row.valid(&scope::checked(b,terms).await?){return Err(CONFLICT)}
        let mut frame=row.player.frame().await?;
        row.lease=reports::id()?;
        row.detached=false;row.touched=Instant::now();
        frame["id"]=json!(id);
        frame["lease"]=json!(row.lease);
        frame["entry"]=json!(row.player.entry);
        frame["keep"]=json!(row.scope["keep"]==true);
        frame["record"]=json!(row.scope["record"]==true);
        frame["dynamic"]=json!(row.player.worker.is_some());
        frame["port"]=row.player.worker.as_ref().map_or_else(||json!(""),|w|json!(w.port));
        return Ok(frame)
    }
    let live=if row.scope["term"].is_null()&&row.scope["sid"].is_null(){vec![]}else{
        h.host.display(&h.auth.token).await.map_err(|_|IO)?.0
    };
    let checked=scope::checked(&row.scope,&live).await?;
    if !row.valid(&checked){return Err(CONFLICT)}
    if row.player.session!=checked.session{row.player.session=None}
    row.detached=false;
    let result=manual::run(row,b,id).await;
    row.touched=Instant::now();
    result
}
