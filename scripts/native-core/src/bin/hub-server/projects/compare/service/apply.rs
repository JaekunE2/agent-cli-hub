use super::*;
pub(super) async fn run(h:Hub,scope:Scope,b:V)->Checked<Reply>{
    let lease=record::Lease::acquire(&scope)?;
    let hub=h.clone();
    let q=scope.query.clone();
    let (v,row,data,catalog)=spawn_blocking(move||{
        let (file,original)=record::load(&scope,false)?;
        let mut v=original.clone();
        record::restore(&scope,&mut v);
        if v["id"]!=b["id"]||v["state"]!="done"||!v["applied"].is_null(){return Err(stale())}
        repo::fresh(&scope,&v)?;
        let row=check::row(&v,&b["candidateId"])?;
        let data=repo::Input::gather(&scope,&v,&hub.auth.token)?;
        check::validate(&scope,&v,&row,&data)?;
        if !s(&v["path"]).is_empty(){
            let proof=check::verify(&scope,&v,&row,&data)?;
            if proof["status"]!="pass"{return Err(stale())}
        }
        if original!=v{file.save(&v).map_err(|_|stale())?}
        Ok((v,row,data,targets::catalog()?))
    }).await.map_err(|_|unavailable())??;
    if v["screen"].is_object(){
        let mut tested=row.clone();
        screen::verify(&h,&v,&mut tested).await?;
        if tested["screen"]["passed"]!=true{return Err(stale())}
    }
    let scope=Scope::load(&h,q,true).await?;
    if !scope.matches(&v){return Err(stale())}
    let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|unavailable())?;
    spawn_blocking(move||{
        let _lease=lease;
        let run=repo::apply(&h,&scope,&v,&row,&data,&terms)?;
        record::output(&scope,&run,false,&catalog).map(ok)
    }).await.map_err(|_|unavailable())?
}
