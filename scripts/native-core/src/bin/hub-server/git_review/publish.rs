use super::*;
mod destination;
pub(super) mod remote;
pub(super) fn attach(dir:&str,view:&mut V,paired:bool){
    if let Some(t)=destination::get(dir,view,paired){
        view["pushTarget"]=json!(t.label());
        view["pushKey"]=json!(t.key);
        if t.name=="origin"&&t.dest==view["branch"]&&t.link["base"].is_string(){
            let origin=git(dir,&["config","--get","remote.origin.url"]).ok();
            if origin.as_deref().and_then(|url|remote::link(url.trim(),paired)).as_ref()==Some(&t.link){
                view["canCheckCi"]=json!(true);
                view["canCreatePr"]=json!(!paired&&t.link["lab"]==false&&view["review"]["canCommit"]==true);
            }
        }
        view["origin"]=t.link;
    }else{view["origin"]=V::Null}
}
pub(super) fn send(h:&Hub,dir:&str,s:&scope::Scope,q:&V)->Result<V>{
    let view=changes::snapshot(dir,s,Some(""))?;
    write::guard::matches(&view,q)?;
    if view["review"]["canCommit"]!=true{return Err(DENIED)}
    let t=destination::get(dir,&view,s.remote).ok_or(DENIED)?;
    if q["pushKey"]!=t.key||q["expectedPush"]!=t.label(){return Err(STALE)}
    write::guard::refresh(h,s,dir,q)?;
    let head=text(&view["commits"][0]["hash"]);
    let branch=text(&view["branch"]);
    let current=git(dir,&["symbolic-ref","--quiet","HEAD"])?;
    if current.trim()!=format!("refs/heads/{branch}")||git(dir,&["rev-parse","HEAD"])?.trim()!=head{return Err(STALE)}
    // Explicit object + destination prevents a later local commit being included by accident.
    let arg=format!("{head}:refs/heads/{}",t.dest);
    let push=git(dir,&["-c",&format!("remote.{}.mirror=false",t.name),"-c","protocol.ext.allow=never",
        "-c","http.lowSpeedLimit=20","-c","http.lowSpeedTime=25","push","--porcelain","--no-force",
        "--no-follow-tags","--recurse-submodules=no","--",&t.name,&arg]);
    if push.is_err(){
        return Err((StatusCode::UNPROCESSABLE_ENTITY,"푸시 확인 실패 · 인증과 원격 브랜치 상태를 확인하세요. 강제 푸시는 실행하지 않았습니다."))
    }
    let label=t.label();
    let mut tracked=!text(&view["upstream"]).is_empty();
    if !tracked&&git(dir,&["rev-parse","HEAD"]).is_ok_and(|x|x.trim()==head){
        tracked=git(dir,&["branch",&format!("--set-upstream-to={label}"),"--",branch]).is_ok();
    }
    Ok(json!({"ok":true,"hash":head,"target":label,"tracked":tracked}))
}
