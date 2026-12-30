use super::*;

pub(super) async fn target(hub:&Hub,app:&V,action:&V,target:&Option<V>)->Option<V>{
    if app["session"]["autoPinArtifacts"]==false||matches!(text(&action["kind"]),"agent"|"local")
        ||["viewDir","dataDir"].iter().all(|k|text(&app["outputs"][*k]).is_empty()){return None}
    if let Some(term)=target{return Some(term.clone())}
    let sid=text(&app["session"]["pinnedSessionId"]);
    if sid.is_empty()&&app["session"]["autoMatchCwd"]!=true{return None}
    if let Some(term)=link::find(hub,app).await.ok()?{return Some(term)}
    if sid.is_empty(){return None}
    let id=sid.to_owned();
    spawn_blocking(move||crate::history::resume_source(&id).map(|_|json!({"sessionId":id}))).await.ok()?
}

pub(super) fn changed(t:&Task,files:&V)->Vec<V>{
    let mut found=vec![];
    for (name,limit) in [("views",3),("data",2)]{
        let old:HashMap<_,_>=rows(&t.before[name]).iter().map(|v|(text(&v["path"]),v)).collect();
        found.extend(rows(&files[name]).iter().filter(|v|
            old.get(text(&v["path"])).is_none_or(|prior|*prior!=*v)
        ).take(limit).cloned());
    }
    found
}

pub(super) async fn save(t:&mut Task,files:Vec<V>){
    let Some(term)=&t.pin else{return};
    if files.is_empty(){return}
    match artifacts::attach(term,files).await{
        Ok(paths)=>t.row["pinnedArtifacts"]=paths,
        Err(_)=>t.row["pinWarning"]=json!(true)
    }
}
