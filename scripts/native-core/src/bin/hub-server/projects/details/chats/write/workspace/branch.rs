use super::*;
pub(super) fn stage(ctx:&Context,b:&V,p:&V,t:&V,c:&V)->Response{
    if c["isolation"].is_object()&&c["isolation"]["closed"]!=true{
        return Err(error(StatusCode::CONFLICT,"열려 있는 격리 폴더에서는 대화만 분기할 수 있습니다."))
    }
    let branch=&b["branchFrom"];
    let i=branch["index"].as_u64().ok_or_else(invalid)? as usize;
    let m=rows(&c["messages"]).get(i).ok_or_else(conflict)?;
    if !m["ts"].is_string()||m["ts"]!=branch["ts"]||!m["error"].is_null()||
        branch["edit"]==true&&m["role"]!="user"{return Err(conflict())}
    let dir=verify::source(p,t)?;
    let id=key()?;
    let (snapshot,base)=chat::stage(p,&dir,&id)?;
    let meta=json!({"kind":"copy","workspace":snapshot.path(),"taskId":t["id"],"version":t["version"],
        "base":base,"source":dir,"createdAt":now()});
    let result=save::commit(ctx,false,b,|fresh,task,link|{
        let idx=verify::unchanged(ctx,link,fresh,task,p,c)?;
        if !chat::managed(fresh,snapshot.path()){return Err(conflict())}
        edit::branch::make(list(link,&ctx.1)?,Some(idx),b,Some((&id,&meta)))
    })?;
    let _=snapshot.keep();
    Ok(result)
}
