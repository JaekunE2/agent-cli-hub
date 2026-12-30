use super::*;
const PATH:&str="data/projects.json";
pub(in crate::projects) fn open()->Result<(sessions::disk::File,V)>{
    let f=sessions::disk::File::open(PATH)?;
    let mut data=f.read()?.unwrap_or_else(||json!({"projects":[]}));
    if data.is_array(){data=json!({"projects":data})}
    if !data["projects"].is_array(){return Err(IO)}
    if data.get("links").is_none(){data["links"]=json!({})}
    if data.get("hidden").is_none(){data["hidden"]=json!([])}
    if !data["links"].is_object()||links::hidden(&data["hidden"]).is_none(){return Err(IO)}
    let mut seen=HashSet::new();
    for row in rows(&data["projects"]){
        if text(&row["id"]).is_empty()||!seen.insert(text(&row["id"])){return Err(IO)}
    }
    Ok((f,data))
}
pub(super) fn apply(path:&str,b:&V,terms:&[V],relay:bool)->Result<(V,String,bool)>{
    let head=if path=="/api/projects"{versions::base(b)}else{None};
    use crate::projects::plan::snapshot::runs;
    let finished=runs::fetch(path,b).map_err(|(status,_)|(status,"작업 완료 스냅샷의 원본과 저장 위치를 확인하세요."))?;
    let _lock=sessions::WRITE.write().map_err(|_|IO)?;
    let (f,mut data)=open()?;
    let resources=path=="/api/projects/resources";
    let raw=&b[if resources{"projectId"}else{"id"}];
    if !raw.is_null()&&!raw.is_string(){return Err(INVALID)}
    let id=text(raw);
    let pos=rows(&data["projects"]).iter().position(|p|p["id"]==id);
    if resources{
        let p=pos.ok_or(UNKNOWN)?;
        if b.get("revision").is_some()&&data["projects"][p]["revision"]!=b["revision"]{return Err(STALE)}
        if !b["resources"].is_array(){return Err(INVALID)}
        let clean=sessions::resources(&b["resources"]);
        let link=&mut data["links"][id];
        if link.is_null(){*link=json!({"ids":[]})}
        if !link.is_object(){return Err(IO)}
        let changed=link["resources"]!=clean;
        if changed{
            link["resources"]=clean.clone();
            f.save(&data)?;
            store::invalidate();
        }
        return Ok((json!({"ok":true,"resources":clean}),id.into(),changed))
    }
    if pos.is_some_and(|i|rows(&data["projects"][i]["tasks"]).iter().any(|t|t["nativeLaunch"].is_object())){
        return Err((StatusCode::CONFLICT,"카드를 실행 중입니다. 실행 상태를 확인한 후 다시 저장하세요."))
    }
    let local;
    let b=if relay&&path=="/api/projects"{
        local=remote::draft(b,&data["projects"][pos.ok_or(UNKNOWN)?])?;
        &local
    }else{b};
    let (mut value,id,changed)=cycle::edit(path,b,terms,&mut data,pos,head)?;
    if changed{
        if !finished.is_empty(){
            let project=&mut data["projects"][pos.ok_or(STALE)?];
            runs::complete(project,&finished).ok_or(STALE)?;
            view::restore(&mut value["project"],project).ok_or(IO)?;
        }
        f.save(&data)?;
        for (_,stage) in finished{let _=stage.keep();}
        store::invalidate();
    }
    Ok((value,id,changed))
}
