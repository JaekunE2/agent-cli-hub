use super::*;
pub(super) async fn read(s:&Site,b:&V,id:u64,token:&str)->Fetch<V>{
    let jobs=client::get(s,&format!("/pipelines/{id}/jobs?scope%5B%5D=failed&per_page=100")).await?;
    let items=jobs.as_array().ok_or(BAD)?.iter().filter_map(|j|{
        if j["status"]!="failed"||j["commit"]["id"]!=s.head{return None}
        let i=number(&j["id"])?;
        let name=clean(text(&j["name"]),token).chars().take(218).collect::<String>();
        Some(json!({"id":i,"text":format!("CI 실패 · {} · {name}",&s.head[..8]),
            "url":format!("{}/-/jobs/{i}",s.base),"done":false}))
    }).take(100).collect::<Vec<_>>();
    if b["action"]=="jobs"{return Ok(json!({"items":items}))}
    let job=number(&b["job"]).filter(|i|items.iter().any(|v|v["id"]==*i)).ok_or(CHANGED)?;
    let raw=client::get(s,&format!("/jobs/{job}/trace")).await?;
    let safe=clean(raw.as_str().ok_or(BAD)?,token);
    let lines=safe.lines().rev().take(60).collect::<Vec<_>>();
    let tail=lines.into_iter().rev().collect::<Vec<_>>().join("\n");
    let start=tail.char_indices().rev().nth(5999).map(|(i,_)|i).unwrap_or(0);
    Ok(json!({"trace":tail[start..]}))
}
