use super::*;
mod transcript;
mod guard;
pub(in crate::projects::edit::run) use guard::{record,stamp,prompt};
pub(in crate::projects) async fn recover_team(h:&Hub,b:&V)->bool{
    if *h.stop.borrow()||!h.host.project{return false}
    let Ok(v)=dispatch(h.clone(),b.clone()).await else{return false};
    v["existing"]!=true&&v["sessionId"]==b["_recover"]["sessionId"]&&
        v["projectTask"]["taskId"]==b["taskId"]&&v["projectTask"]["projectId"]==b["projectId"]
}
pub(in crate::projects::edit::run) fn allowed(b:&V)->bool{
    let opt=&b["_recover"];
    let Some(key)=opt["key"].as_str()else{return false};
    let Some(data)=crate::history::policy::load("data/project-collab.json")else{return false};
    let policy=&data["projects"][text(&b["projectId"])]["team"];
    let sub=&policy["sessions"][key];
    policy["attempts"][key]==*opt&&policy["recoverySince"]==opt["since"]&&
        opt["since"].as_u64().is_some_and(|n|n>0)&&sub["muted"]!=true&&sub["pending"]!=true&&
        opt["at"].as_u64().is_some_and(|n|n<=now()&&now().saturating_sub(n)<60000)&&rows(&sub["done"]).len()<8
}
pub(in crate::projects::edit::run) fn configure(p:&V,t:&V,b:&V,port:u16,token:&str)->Output{
    if !b["_recover"].is_object(){return input::config(p,t,b["retry"]==true,port,token)}
    let r=&t["lastRun"];
    let mut cfg=json!({"cwd":writer::folder(p,t).ok_or_else(||deny(STALE))?,
        "title":t["title"],"resume":t["lastSessionId"],"kind":r["agent"],
        "account":text(&r["account"]),"effort":text(&r["effort"]),"model":text(&r["model"])});
    settings::tier::inherit(&mut cfg,&[r]);
    Ok(cfg)
}
pub(in crate::projects::edit::run) async fn start(h:&Hub,spec:V,opt:Option<V>)->Output{
    if let Some(b)=opt{
        if spec["meta"]["sessionId"]!=b["_recover"]["sessionId"]||!spawn_blocking(move||allowed(&b)).await.unwrap_or(false)||*h.stop.borrow(){
            return Err((StatusCode::CONFLICT,Json(json!({"error":STALE.1,"delivery":"not-sent"}))))
        }
    }
    crate::launch::start_pty(h,spec).await
}
#[cfg(test)] mod tests;
