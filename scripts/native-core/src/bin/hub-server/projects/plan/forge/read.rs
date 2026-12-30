use super::*;
pub(super) async fn local(State(h):State<Hub>,OriginalUri(uri):OriginalUri,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !crate::sessions::local(&headers){return deny()}
    inspect(&h,uri.path(),&json!(q),false).await.map(ok).unwrap_or_else(|e|e)
}
pub(crate) async fn remote(h:Hub,path:&str,q:V)->Reply{
    if !matches!(path,"/api/projects/ci"|"/api/git/ci"){return deny()}
    match inspect(&h,path,&q,true).await{
        Ok(mut v)=>{crate::library::remote::redact(&mut v,&h.auth.token);ok(v)}
        Err(e)=>e
    }
}
async fn inspect(h:&Hub,path:&str,q:&V,remote:bool)->Result<V>{
    let pj=path.starts_with("/api/projects/");
    let t=target::select(h,pj,q,remote).await?;
    if path=="/api/git/pr/draft"{
        let auth=h.auth.clone();
        return spawn_blocking(move||draft::make(&t.cwd,&auth.token)).await.map_err(|_|stale())?.ok_or_else(stale)
    }
    static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(4);
    let _permit=LIMIT.try_acquire().map_err(|_|error("CI 조회 중입니다. 잠시 후 다시 시도하세요."))?;
    let result=if let Some(s)=site::load(&t.cwd,remote).await{
        let view=checks::read(&s).await.unwrap_or_else(checks::unavailable);
        if site::load(&t.cwd,remote).await.as_ref()!=Some(&s){return Err(stale())}
        view
    }else{checks::unavailable("현재 브랜치, Git 커밋과 지원하는 원격 저장소를 확인하세요.")};
    if target::select(h,pj,q,remote).await?!=t{return Err(stale())}
    let mut out=result;
    out["ok"]=json!(true);
    watch::attach(&t,&mut out,remote).await?;
    if let Some(list)=out["checks"].as_array_mut(){
        for v in list{v["name"]=json!(clean(text(&v["name"]),&h.auth.token))}
    }
    Ok(out)
}
