use super::*;
mod logs;
pub(crate) fn gitlab_session(d:&str,q:&V,token:&str)->Fetch<V>{
    let s=site::read(d,false).ok_or(BAD)?;
    if !s.lab||q["base"]!=s.base||q["head"]!=s.head||!oid(&q["head"]){return Err(CHANGED)}
    let data=tokio::runtime::Handle::current().block_on(fetch(&s,q,token))?;
    if site::read(d,false).as_ref()!=Some(&s){return Err(CHANGED)}
    Ok(data)
}
async fn fetch(s:&Site,b:&V,token:&str)->Fetch<V>{
    let action=text(&b["action"]);
    if action=="issues"{
        let q=text(&b["query"]).trim().chars().take(120).collect::<String>();
        let n=q.trim_start_matches('#');
        let search=if !n.is_empty()&&n.bytes().all(|v|v.is_ascii_digit()){
            format!("iids%5B%5D={n}&state=all")
        }else{format!("state=opened&search={}&in=title",site::escape(&q))};
        let r=client::get(s,&format!("/issues?per_page=20&order_by=updated_at&{search}")).await?;
        let items=r.as_array().ok_or(BAD)?.iter().filter_map(|v|{
            let i=number(&v["iid"])?;
            let label=clean(text(&v["title"]),token).chars().take(220).collect::<String>();
            Some(json!({"text":format!("#{i} {label}"),"url":format!("{}/-/issues/{i}",s.base),"done":false}))
        }).take(20).collect::<Vec<_>>();
        return Ok(json!({"items":items}))
    }
    if !matches!(action,"jobs"|"trace"){return Err(BAD)}
    let list=client::get(s,&format!("/pipelines?sha={}&per_page=20",s.head)).await?;
    let Some(id)=list.as_array().ok_or(BAD)?.iter().filter(|v|v["sha"]==s.head&&v["ref"]==s.branch)
        .find_map(|v|number(&v["id"]))else{return Ok(json!({"items":[]}))};
    logs::read(s,b,id,token).await
}
#[cfg(test)] mod tests;
