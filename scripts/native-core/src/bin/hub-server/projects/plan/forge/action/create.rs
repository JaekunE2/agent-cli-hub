use super::*;
pub(in crate::projects::plan::forge) fn validate(title:&str,base:&str,body:&str,s:&Site,token:&str)->Fetch<()>{
    if title.trim().is_empty()||title.encode_utf16().count()>200||title.chars().any(char::is_control)||
        body.len()>65536||body.contains('\0')||clean(title,token)!=title||clean(body,token)!=body||
        base.is_empty()||base==s.branch||base.len()>240||base.starts_with('-')||base.contains("..")||
        base.split('/').any(|v|v.is_empty()||v.starts_with('.')||v.ends_with(".lock")||v.ends_with('.'))||
        base.chars().any(|c|c.is_control()||" *@^~:?[]\\".contains(c)){
        return Err("제목, 본문과 대상 브랜치를 확인하세요.")
    }
    Ok(())
}
pub(in crate::projects::plan::forge) async fn publish(s:&Site,title:&str,base:&str,body:&str,draft:bool)->Fetch<V>{
    if let Some(r)=lookup::open(s).await?{
        if r["commit"]!=s.head{return Err(CHANGED)}
        return Ok(r)
    }
    let route=if s.lab{"/repository/branches/"}else{"/branches/"};
    let remote=client::get(s,&format!("{route}{}",site::escape(&s.branch))).await?;
    if remote["commit"][if s.lab{"id"}else{"sha"}]!=s.head{return Err("현재 작업 브랜치를 먼저 푸시하세요.")}
    if !site::clean(s).await||site::load(&s.cwd,false).await.as_ref()!=Some(s){return Err(CHANGED)}
    let (endpoint,fields)=if s.lab{
        let name=if draft{format!("Draft: {title}")}else{title.into()};
        ("/merge_requests",json!({"source_branch":s.branch,"target_branch":base,"title":name,"description":body}))
    }else{
        ("/pulls",json!({"head":s.branch,"base":base,"title":title,"draft":draft,"body":body}))
    };
    let r=client::create(s,endpoint,fields).await?;
    let reference=lookup::reference(s,&r)?;
    if reference["commit"]!=s.head{return Err(CHANGED)}
    Ok(reference)
}
