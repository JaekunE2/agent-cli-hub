use super::*;
pub(super) fn bound(s:&scope::Scope,q:&V,dir:&str,terms:&[V],edit:bool)->Result<()>{
    if s.owner.is_empty(){
        if text(&q["id"]).is_empty(){return Err(DENIED)}
    }else if text(&q["ownerTerm"]).is_empty()||number(&q["ownerStarted"]).is_none()||number(&q["targetRevision"])!=Some(s.rev)||text(&q["cwd"])!=s.display{
        return Err(STALE)
    }
    if text(&q["expectedRoot"])!=s.label(dir){return Err(STALE)}
    if edit&&q["sharedConfirmed"]!=true&&read::peers(dir,terms,&s.owner)>0{
        return Err((StatusCode::CONFLICT,"같은 작업 폴더를 사용하는 세션이 있습니다. 공유 범위를 확인하세요."))
    }
    Ok(())
}
pub(in crate::git_review) fn refresh(h:&Hub,s:&scope::Scope,dir:&str,q:&V)->Result<()>{
    let (terms,_)=tokio::runtime::Handle::current().block_on(h.host.display(&h.auth.token)).map_err(|_|FAILED)?;
    let now=scope::Scope::resolve(q,s.remote,&terms)?;
    if now.cwd!=s.cwd||now.owner!=s.owner||now.rev!=s.rev||root(&now.cwd)?!=dir{return Err(STALE)}
    bound(&now,q,dir,&terms,true)
}
pub(in crate::git_review) fn matches(view:&V,q:&V)->Result<()>{
    if q["review"]["staged"]!=view["review"]["staged"]||q["expectedBranch"]!=view["branch"]||
        text(&q["expectedHead"])!=text(&view["commits"][0]["hash"]){return Err(CHANGED)}
    Ok(())
}
