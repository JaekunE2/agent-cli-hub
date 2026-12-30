use super::*;
use std::time::Duration;
mod fetch;
mod ingest;
mod poll;
mod report;
pub(super) use poll::run;
pub(super) use report::submit;
#[cfg(test)]
mod tests;

const MARK:&str="<!-- ach-requests -->";
const ERROR:Failure=(Code::BAD_GATEWAY,"GitHub 요청이 실패했습니다. 저장소와 연결 권한을 확인하세요.");
const INACTIVE:Failure=(Code::BAD_REQUEST,"GitHub 연동 설정을 확인하세요.");
static ACCESS:tokio::sync::Mutex<()>=tokio::sync::Mutex::const_new(());
fn setting(cfg:&V)->Result<V>{
    let x=&cfg["github"];
    let opt=if x.is_string(){json!({"repo":x})}else{x.clone()};
    let (owner,repo)=text(&opt["repo"]).split_once('/').ok_or(INACTIVE)?;
    for part in [owner,repo]{
        if matches!(part,""|"."|"..")||part.len()>120||
            !part.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'-'|b'.'|b'_')){
            return Err(INACTIVE)
        }
    }
    Ok(opt)
}
fn saved<'a>(db:&'a V,opt:&V)->&'a V{
    let v=&db["github"];
    if v["repo"].is_null()||v["repo"]==opt["repo"]{v}else{&V::Null}
}
pub(super) fn info(cfg:&V,db:&V)->V{
    let Ok(opt)=setting(cfg)else{return V::Null};
    let data=saved(db,&opt);
    json!({"repo":opt["repo"],"label":opt["label"],"lastPoll":data["lastPoll"],"error":data["error"]})
}
pub(in crate::plugins) fn start(h:&Hub){
    if !crate::instance::enabled(h.port,"CCD_WATCHDOG"){return}
    let mut stop=h.stop.subscribe();
    let hub=h.clone();
    tokio::spawn(async move{
        tokio::time::sleep(Duration::from_secs(5)).await;
        loop{
            let Ok(opt)=task(||setting(&config()?)).await else{return};
            let every=opt["every"].as_u64().filter(|v|*v>0).unwrap_or(300).clamp(60,86400);
            let _=run(hub.clone(),false).await;
            tokio::select!{
                _=stop.changed()=>return,
                _=tokio::time::sleep(Duration::from_secs(every))=>{}
            }
        }
    });
}
