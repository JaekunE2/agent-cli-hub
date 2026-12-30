use super::*;
pub(super) async fn execute(ctx:Arc<Work>,mut job:Job)->Checked<()>{
    loop{
        let helper=ctx.clone();
        let (j,row)=spawn_blocking(move||helper.get(&job).map(|v|(job,v))).await.map_err(|_|unavailable())??;
        job=j;
        let mut failed=row.clone();
        let result=work(&ctx,&job,row).await;
        let helper=ctx.clone();
        let next=spawn_blocking(move||{
            let row=result.unwrap_or_else(|(_,Json(e))|{
                failed["state"]=json!("failed");
                failed["error"]=json!(crate::redaction::clean(s(&e["error"]),&helper.h.auth.token).chars().take(280).collect::<String>());
                failed
            });
            helper.put(job.index,&row)?;
            if helper.run["repair"]==true&&job.left.is_null()&&row["check"]=="fail"&&!*helper.h.stop.borrow(){
                let mut retry=Job::new(job.target);
                retry.target["label"]=json!(format!("{} · 재수정",s(&row["label"])));
                retry.left=row;
                return helper.append(retry).map(Some)
            }
            Ok(None)
        }).await.map_err(|_|unavailable())??;
        if let Some(retry)=next{job=retry}else{return Ok(())}
    }
}
async fn work(ctx:&Arc<Work>,job:&Job,mut row:V)->Checked<V>{
    if *ctx.h.stop.borrow(){return Err(unavailable())}
    let edits=generate::edits(ctx,job).await?;
    let index=job.index;
    let w=ctx.clone();
    let mut checked=spawn_blocking(move||{
        if *w.h.stop.borrow(){return Err(unavailable())}
        let files:Vec<_>=edits.as_object().ok_or_else(bad)?.keys().cloned().collect();
        row["fileCount"]=json!(files.len());
        row["files"]=json!(files);
        row["commit"]=json!(repo::render(&w.run,&w.data,&edits,false)?);
        row["edits"]=edits;
        row["testDigest"]=w.run["digest"].clone();
        row["state"]=json!("checking");
        check::prepared(&w.scope,&row,&w.data)?;
        w.put(index,&row)?;
        if s(&w.run["path"]).is_empty(){return Ok(row)}
        let result=check::verify(&w.scope,&w.run,&row,&w.data)?;
        row["check"]=result["status"].clone();
        row["testSummary"]=result["evidence"]["summary"].clone();
        row["evidenceId"]=result["id"].clone();
        Ok(row)
    }).await.map_err(|_|unavailable())??;
    screen::verify(&ctx.h,&ctx.run,&mut checked).await?;
    checked["state"]=json!("done");
    Ok(checked)
}
