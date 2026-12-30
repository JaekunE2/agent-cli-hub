use super::*;

pub(super) async fn load(id:String)->Result<V,Fail>{
    spawn_blocking(move||{
        let path=std::env::current_dir().map_err(|_|unavailable())?.join("data/app-runs.json");
        if !path.try_exists().map_err(|_|unavailable())?{return Ok(V::Null)}
        let mut db=disk::read(&path,16*1024*1024).and_then(|b|disk::parse(&b))
            .filter(V::is_object).ok_or_else(unavailable)?;
        let mut list=db[&id].take();
        if let Some(items)=list.as_array_mut(){
            items.retain(|r|crate::store::runs::matches_app(r,&id));
        }
        Ok(list)
    }).await.map_err(|_|unavailable())?
}
fn kind(run:&V)->&'static str{
    let msg=match text(&run["stderr"]){""=>text(&run["stdout"]),s=>s}.to_lowercase();
    if msg.contains("eaddrinuse")||msg.contains("port")&&["already","in use","occupied"].iter().any(|s|msg.contains(*s))
        ||msg.contains("포트")&&(msg.contains("사용 중")||msg.contains("충돌")){"port"}
    else if ["enoent","not recognized","command not found","modulenotfound","runtime missing","runtime required","런타임 누락","런타임 필요"]
        .iter().any(|s|msg.contains(*s)){"runtime"}else{"start"}
}
fn summary(run:&V)->V{
    if !matches!(text(&run["status"]),"ok"|"running"|"error"){return V::Null}
    json!({"actionId":run["actionId"],"status":run["status"]})
}
pub(super) fn attach(out:&mut V,list:&[V]){
    let latest=|id:&str|list.iter().find(|r|r["actionId"]==id).unwrap_or(&V::Null);
    let update=latest("__update__");
    let setup=latest("__setup__");
    if !update.is_null(){out["update"]=summary(update)}
    if !setup.is_null()&&text(&setup["startedAt"])>=text(&update["startedAt"]){out["setup"]=summary(setup)}
    out["log"]=V::Null;
    if list.first().is_some_and(|r|r["actionId"]=="stop"&&r["status"]=="ok"){return}
    let start=latest("start");
    if out["state"]=="inactive"&&matches!(text(&start["status"]),"running"|"error"){
        out["state"]=json!("startFailed");
        out["failureKind"]=json!(kind(start));
    }
    if out["state"]=="startFailed"&&start["status"]=="error"{out["log"]=summary(start)}
}
