use super::*;
pub(super) async fn set(h:&Hub,pj:bool,q:&V,b:&V)->Result<V>{
    let t=target::select(h,pj,q,false).await?;
    let (kind,mut new)=identity(&t);
    let old=kind.get(&new).await.map_err(error)?;
    if b["enabled"]==false{
        if old["state"]!="watching"{return Ok(old)}
        new=old.clone();
        new["state"]=json!("cancelled");
    }else{
        if !oid(&b["commit"])||!eligible(&t)||old["state"]=="claimed"{return Err(stale())}
        let s=site::load(&t.cwd,false).await.ok_or_else(stale)?;
        let _guard=claim(&s)?;
        let v=checks::read(&s).await.map_err(error)?;
        let pull=&v["pull"];
        if pull["state"]!="OPEN"||pull["commit"]!=s.head||b["commit"]!=s.head||
            v["state"]=="different-commit"||!site::clean(&s).await||
            site::load(&t.cwd,false).await.as_ref()!=Some(&s)||target::select(h,pj,q,false).await?!=t{return Err(stale())}
        let handled=rows(&old["handled"]);
        let event=format!("{}@{}",text(&pull["url"]),s.head);
        if handled.contains(&json!(event)){return Err(error("이 커밋의 CI 실패를 이미 처리했습니다."))}
        if pj{
            new["version"]=json!(text(&t.task["version"]));
            new["projectVersion"]=json!(text(&t.project["currentVersion"]));
        }else{
            if b["ownerTerm"].is_string()&&b["termId"]!=b["ownerTerm"]{return Err(stale())}
            owner::bind(h,&t,b,&mut new).await?;
        }
        new["commit"]=json!(s.head);
        new["url"]=pull["url"].clone();
        new["cwd"]=json!(t.cwd);
        new["branch"]=json!(s.branch);
        new["state"]=json!("watching");
        new["handled"]=json!(handled);
        let key=json!([&new,crate::usage::millis()]);
        new["requestId"]=json!(&crate::schedule::storage::digest(key.to_string().as_bytes())[..32]);
    }
    new["updatedAt"]=json!(crate::usage::millis());
    kind.save(&old,&new).await.map_err(error)?;
    Ok(new)
}
