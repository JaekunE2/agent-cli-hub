use super::*;
pub(super) fn reference(s:&Site,r:&V)->Fetch<V>{
    let (key,part,commit)=if s.lab{("iid","/-/merge_requests/",&r["sha"])}
        else{("number","/pull/",&r["head"]["sha"])};
    let n=number(&r[key]).ok_or(BAD)?;
    if !oid(commit){return Err(BAD)}
    Ok(json!({"number":n,"commit":commit,"url":format!("{}{part}{n}",s.base),"state":"OPEN"}))
}
fn matches(s:&Site,r:&V)->bool{
    if s.lab{
        r["source_branch"]==s.branch&&number(&r["source_project_id"]).is_some()&&
            r["source_project_id"]==r["target_project_id"]
    }else{
        r["head"]["ref"]==s.branch&&text(&r["head"]["repo"]["full_name"]).eq_ignore_ascii_case(&s.repo)
    }
}
pub(super) async fn open(s:&Site)->Fetch<Option<V>>{
    let (path,key)=if s.lab{
        (format!("/merge_requests?state=opened&source_branch={}",site::escape(&s.branch)),"iid")
    }else{
        let owner=s.repo.split('/').next().ok_or(BAD)?;
        (format!("/pulls?state=open&head={}",site::escape(&format!("{owner}:{}",s.branch))),"number")
    };
    let mut list=client::all(s,&path,key).await?.into_iter().filter(|r|matches(s,r));
    let first=list.next();
    if list.next().is_some(){return Err("열린 요청이 여러 개입니다. 대상 브랜치를 확인하세요.")}
    first.map(|r|reference(s,&r)).transpose()
}
pub(super) async fn recent(s:&Site,issues:bool)->Fetch<Vec<String>>{
    if !issues&&!s.lab{return Err(BAD)}
    let part=if issues{"issues"}else{"merge_requests"};
    let query=if s.lab{"scope=all&order_by=created_at&sort=desc"}else{"state=all&sort=created&direction=desc"};
    let body=client::get(s,&format!("/{part}?per_page=100&{query}")).await?;
    let route=if s.lab{"/-/"}else{"/"};
    Ok(body.as_array().ok_or(BAD)?.iter().filter(|r|r["pull_request"].is_null())
        .filter_map(|r|number(&r[if s.lab{"iid"}else{"number"}]))
        .map(|v|format!("{}{route}{part}/{v}",s.base)).collect())
}
