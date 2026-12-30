use super::*;
use crate::sessions::disk::File;
mod checks;
fn storage()->Reply{fail(StatusCode::INTERNAL_SERVER_ERROR,"배포 확인 기록을 처리하지 못했습니다.")}
fn records(p:&V)->Result<(File,V)>{
    let key=crate::schedule::storage::digest(text(&p["id"]).as_bytes());
    let f=File::open(format!("data/project-releases/{key}.json")).map_err(|_|storage())?;
    let data=f.read().map_err(|_|storage())?.unwrap_or_else(||json!({}));
    if !data.is_object(){return Err(storage())}
    Ok((f,data))
}
fn eligible(v:&V)->bool{
    let rev=text(&v["completedCommit"]);
    text(&v["snapshotId"]).is_empty()&&repository::sha(rev).is_ok()&&rev==rev.to_ascii_lowercase()
}
fn at(saved:&V,v:&V)->i64{
    let row=&saved[text(&v["number"])];
    if !eligible(v)||row["commit"]!=v["completedCommit"]{return 0}
    row["at"].as_i64().filter(|&n|n>0&&n<=crate::usage::millis()).unwrap_or(0)
}
pub(in crate::projects::plan) async fn save(headers:HeaderMap,Query(q):Query<Params>,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return deny()}
    if !b["confirmed"].is_boolean()||!b["expectedAt"].is_u64()||!b["revision"].is_u64(){return invalid()}
    tokio::task::spawn_blocking(move||update(q,b)).await.unwrap_or_else(|_|Err(storage())).unwrap_or_else(|e|e)
}
fn update(q:Params,b:V)->Result<Reply>{
    let id=q.get("projectId").ok_or_else(invalid)?;
    let num=q.get("version").ok_or_else(invalid)?;
    let p;
    let now;
    {
        let _lock=crate::sessions::WRITE.write().map_err(|_|storage())?;
        p=leader::atomic::Project::read(id)?.p;
        let v=checks::version(&p,num)?;
        let (f,mut data)=records(&p)?;
        if !eligible(v)||b["commit"]!=v["completedCommit"]||b["revision"]!=p["revision"]||
            b["expectedAt"]!=at(&data,v){return Err(stale())}
        now=if b["confirmed"]==true{
            let time=crate::usage::millis();
            data[num]=json!({"commit":b["commit"],"at":time});
            time
        }else{data.as_object_mut().ok_or_else(storage)?.remove(num);0};
        f.save(&data).map_err(|_|storage())?;
    }
    Ok(ok(checks::one(&p,num,now,false)))
}
pub(in crate::projects) use checks::read;
pub(crate) fn confirmed_versions(p:&V)->Vec<(String,u64)>{
    let versions=rows(&p["versions"]);
    if !versions.iter().any(eligible){return vec![]}
    let Ok((_,cache))=records(p)else{return vec![]};
    versions.iter().filter_map(|v|{
        let stamp=at(&cache,v);
        (stamp>0).then(||(text(&v["number"]).to_owned(),stamp as u64))
    }).collect()
}

