use super::*;
use crate::schedule::storage::digest;
mod basis;
pub(super) fn pending()->Vec<V>{
    let Ok(cwd)=std::env::current_dir()else{return vec![]};
    let root=cwd.join("data/project-pending");
    if crate::library::files::directory(&root).ok()!=Some(true){return vec![]}
    let Ok(dir)=std::fs::read_dir(root)else{return vec![]};
    dir.filter_map(|entry|{
        let item=entry.ok()?;
        let path=item.path();
        if path.file_name()?.to_str()?.len()!=69||crate::history::files::plain(&path)?.len()>4096{return None}
        let v=sessions::disk::File::open(path).ok()?.read().ok()??;
        let key=digest(json!([v["projectId"],v["taskId"]]).to_string().as_bytes());
        if item.file_name()!=format!("{key}.json").as_str()||!v["basis"].is_string()||
            now().checked_sub(v["at"].as_u64()?)?>=900_000{return None}
        Some(view::pick(&v,"projectId taskId basis at"))
    }).collect()
}
pub(super) fn retain(h:&Hub,c:&V,terms:&[V])->Result<()>{
    if terms.iter().any(|v|v["projectTask"]["projectId"]==c["projectId"]&&
        v["projectTask"]["taskId"]==c["taskId"]){return Ok(())}
    let _lock=sessions::WRITE.write().map_err(|_|IO)?;
    let (file,mut data)=transaction::open()?;
    let (i,j)=record::find(&data,c)?;
    let p=&data["projects"][i];
    let t=&p["tasks"][j];
    if t["stage"]!="planned"||!t["lastRun"].is_null()||t["nativeLaunch"].is_object()||
        !text(&t["termId"]).is_empty()||t["reviewPaused"]==true||t["autoExclude"]==true||
        t["launchBlock"].is_object()||t["apiExecution"].is_object()||
        ["pausedAt","archivedAt"].iter().any(|k|p[*k].as_u64().unwrap_or(0)>0)||
        c["basis"]!=basis::signature(p,t){return Ok(())}
    let own=!text(&t["agent"]).is_empty();
    let block=json!({"source":if own{"task"}else{"project"},"agent":if own{&t["agent"]}else{&p["agent"]},
        "at":c["at"],"message":"이전 서버의 실행 요청이 남았습니다. 기존 터미널을 확인한 뒤 시작하세요."});
    data["projects"][i]["tasks"][j]["launchBlock"]=block;
    record::save(h,file,data,i)
}
