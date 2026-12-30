use super::*;
async fn git(h:&Hub,op:&str,b:&V)->Result<V>{
    let (status,Json(v))=crate::git_review::serve(h.clone(),op,b.clone(),false,op!="/api/git/review").await;
    if status.is_success()&&v["ok"]==true{Ok(v)}else{Err((status,Json(v)))}
}
pub(super) async fn create(h:&Hub,target:&Target,mut b:V)->Result<V>{
    let mut s=site::load(&target.cwd,false).await.ok_or_else(||error(BAD))?;
    let _lease=claim(&s)?;
    let title=text(&b["title"]).trim().to_owned();
    let base=text(&b["base"]).trim().to_owned();
    let body=text(&b["body"]).to_owned();
    action::validate(&title,&base,&body,&s,&h.auth.token).map_err(error)?;
    let mut state=git(h,"/api/git/review",&b).await?;
    if state["readOnly"]!=false||state["root"]!=b["expectedRoot"]||s.head!=b["expectedHead"]||
        s.branch!=b["expectedBranch"]||s.base!=b["expectedRemote"]||state["origin"]["base"]!=s.base||
        state["pushKey"]!=b["pushKey"]||state["pushTarget"]!=b["expectedPush"]{return Err(stale())}
    let mut out=json!({"ok":true,"root":state["root"]});
    if !site::clean(&s).await{
        if text(&b["commitMessage"]).trim().is_empty(){return Err(error("커밋할 변경 내역과 메시지를 확인하세요."))}
        b["message"]=b["commitMessage"].clone();
        out["committed"]=git(h,"/api/git/commit",&b).await?;
        state=git(h,"/api/git/review",&b).await?;
        if state["origin"]["base"]!=s.base||state["pushTarget"]!=b["expectedPush"]||
            state["commits"][0]["hash"]!=out["committed"]["hash"]||state["branch"]!=s.branch{return Err(stale())}
        b["expectedHead"]=out["committed"]["hash"].clone();
        b["review"]=state["review"].clone();
        b["pushKey"]=state["pushKey"].clone();
        s.head=text(&b["expectedHead"]).to_owned();
    }
    if b["autoPush"]!=false{out["pushed"]=git(h,"/api/git/push",&b).await?}
    if target::select(h,false,&b,false).await?!=*target||site::load(&s.cwd,false).await.as_ref()!=Some(&s){return Err(stale())}
    let r=action::publish(&s,&title,&base,&body,b["draft"]==true).await.map_err(error)?;
    out["url"]=r["url"].clone();
    Ok(out)
}
