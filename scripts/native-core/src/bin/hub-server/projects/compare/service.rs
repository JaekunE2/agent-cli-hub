use super::*;
mod begin;
mod action;
mod apply;
pub(super) async fn run(h:Hub,q:Params,b:Option<V>,remote:bool)->Checked<Reply>{
    if remote&&q.keys().any(|k|!matches!(k.as_str(),"project"|"task"|"tests")){return Err(denied())}
    let scope=Scope::load(&h,q,false).await?;
    if b.as_ref().is_some_and(|v|v["action"]=="apply"){return apply::run(h,scope,b.unwrap()).await}
    spawn_blocking(move||{
        let (file,prior)=record::load(&scope,true)?;
        if let Some(id)=scope.query.get("candidate"){
            if b.is_some(){return Err(bad())}
            repo::fresh(&scope,&prior)?;
            let row=rows(&prior["candidates"]).iter().find(|r|r["id"]==id.as_str()).ok_or_else(missing)?;
            let data=repo::Input::gather(&scope,&prior,&h.auth.token)?;
            return repo::preview(&prior,&data,row,&h.auth.token).map(ok)
        }
        let catalog=if remote{V::Null}else{targets::catalog()?};
        let Some(b)=b else{return record::output(&scope,&prior,remote,&catalog).map(ok)};
        let _lease=record::Lease::acquire(&scope)?;
        let (mut run,mut jobs)=if b["action"]=="start"{begin::start(&scope,&prior,&catalog,&b)?}
            else{action::update(&scope,prior,&catalog,&b)?};
        let data=repo::Input::gather(&scope,&run,&h.auth.token)?;
        check::validate(&scope,&run,&V::Null,&data)?;
        for job in &mut jobs{
            let items=run["candidates"].as_array_mut().ok_or_else(bad)?;
            job.index=items.len();
            items.push(job.stub()?);
        }
        let body=record::output(&scope,&run,false,&catalog)?;
        file.save(&run).map_err(|_|stale())?;
        worker::start(h,scope,run,data,jobs,_lease);
        Ok(ok(body))
    }).await.map_err(|_|unavailable())?
}
