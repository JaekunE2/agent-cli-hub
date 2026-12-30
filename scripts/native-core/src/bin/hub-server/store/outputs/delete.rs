use super::*;

fn changed()->Fail{fail(Code::CONFLICT,"산출물 목록이 바뀌었습니다. 새로고침하세요.")}
fn checked(row:&V)->Result<PathBuf,Fail>{
    let p=PathBuf::from(text(&row["path"]));
    if !safe::directory(p.parent().ok_or_else(denied)?).unwrap_or(false)
        ||scan::metadata(&p,text(&row["name"])).as_ref()!=Some(row){return Err(changed())}
    Ok(p)
}

pub fn purge_paths(store:&V,app:&V)->Result<Vec<PathBuf>,Fail>{
    ownership::exclusive(store,app)?;
    let files=list(app)?;
    rows(&files["data"]).iter().chain(rows(&files["views"])).map(checked).collect()
}
fn apply(id:&str,q:&Params)->Reply{
    let _guard=writer()?;
    let store=disk::snapshot("apps.json")?.1;
    let mut apps=rows(&store["apps"]).iter().filter(|a|a["id"]==id);
    let app=apps.next().ok_or_else(missing)?;
    if apps.next().is_some(){return Err(changed())}
    if rows(&disk::snapshot("app-runs.json")?.1[id]).iter().any(|r|r["status"]=="running"){
        return Err(fail(Code::CONFLICT,"실행이 끝난 뒤 산출물을 삭제하세요."))
    }
    let name=q.get("file").filter(|s|!s.is_empty());
    let age=q.get("olderThanDays").and_then(|s|s.parse::<u32>().ok()).filter(|&n|n>0);
    if name.is_none()&&age.is_none(){return Err(fail(Code::BAD_REQUEST,"file 또는 olderThanDays 파라미터가 필요합니다"))}
    if let Some(s)=name{filename(s)?}
    ownership::exclusive(&store,app)?;
    let limit=chrono::Utc::now().timestamp_millis() as f64-f64::from(age.unwrap_or_default())*86400000.;
    let files=list(app)?;
    let mut deleted=vec![];
    for row in rows(&files["data"]).iter().chain(rows(&files["views"])){
        if let Some(s)=name{
            if row["name"]!=s.as_str(){continue}
        }else if !row["mtimeMs"].as_f64().is_some_and(|ms|ms<limit){continue}
        let path=checked(row)?;
        fs::remove_file(path).map_err(|_|changed())?;
        deleted.push(row["name"].clone());
        if name.is_some(){break}
    }
    if name.is_some()&&deleted.is_empty(){return Err(missing())}
    Ok(Json(json!({"ok":true,"deleted":deleted})))
}
pub async fn remove(h:HeaderMap,Id(id):Id<String>,Query(q):Query<Params>)->Reply{
    local(&h)?;
    spawn_blocking(move||apply(&id,&q)).await.map_err(|_|unavailable())?
}
