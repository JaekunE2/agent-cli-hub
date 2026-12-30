use super::*;
use integrate::ticket;
pub(super) fn run(ctx:&Context,b:&V,p:&V,t:&V,c:&V,terms:&[V])->Response{
    let close=b["closeWorkspace"]==true;
    let dir=verify::source(p,t)?;
    verify::folder(p,t,c)?;
    let workspace=&c["isolation"]["workspace"];
    let work=Path::new(text(workspace));
    if terms.iter().filter(|v|v["exited"].is_null()).any(|v|{
        let cwd=Path::new(text(&v["cwd"]));
        cwd.starts_with(work)||!close&&cwd.starts_with(&dir)
    }){return Err(error(StatusCode::CONFLICT,"사용 중인 터미널의 작업 폴더는 변경할 수 없습니다."))}
    let id=text(&c["id"]).to_owned();
    let _pin=if close{None}else{Some(crate::git_review::integration_lock().ok_or_else(conflict)?)};
    if !close&&matches!(text(&t["stage"]),"doing"|"review"|"merge"){return Err(conflict())}
    let prev=if close{V::Null}else{
        let v=legacy::preview(t,c,&dir).ok_or_else(||
            error(StatusCode::CONFLICT,"브랜치와 작업 범위를 확인하고 원본과 격리 폴더의 변경을 먼저 커밋하세요."))?;
        if b["previewBranch"]==true{
            let key=ticket::save(p,t,&v,"confirmWorkspace",V::Null)?;
            return Ok((json!({"approval":key,"preview":v}),None))
        }
        let saved=ticket::consume(p,t,b,"confirmWorkspace")?;
        if saved["preview"]!=v{return Err(conflict())}
        v
    };
    save::commit(ctx,false,b,|fresh,task,link|{
        verify::unchanged(ctx,link,fresh,task,p,c)?;
        let chats=list(link,&ctx.1)?;
        if !close{
            let head=crate::projects::git::head(text(workspace));
            if head.as_deref()!=prev["commit"].as_str(){return Err(conflict())}
            legacy::apply(&dir,&prev)?;
        }
        for chat in chats.iter_mut().filter(|r|r["isolation"]["workspace"]==*workspace){
            let meta=&mut chat["isolation"];
            if close{
                meta["closed"]=true.into();
                meta["archivedPath"]=workspace.clone();
                meta["retained"]=true.into();
            }else{meta["appliedHead"]=prev["commit"].clone()}
            chat["updatedAt"]=json!(now());
        }
        Ok((id,None))
    })
}
