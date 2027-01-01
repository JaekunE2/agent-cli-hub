use super::*;
use axum::{body::to_bytes,extract::Request};
use std::time::Duration;
mod channel;
mod response;

const CHANNEL:&str="/api/webapps/signal-hud/view/channel";
const BRIEF:&str="/api/webapps/hud-studio/view/hub-brief";
const APK:&str="/api/webapps/hud-studio/view/signal-hud-android.apk";
const FAILED:Failure=(Code::BAD_GATEWAY,"Signal HUD 응답을 확인하세요.");

pub(super) fn routes()->Router<Hub>{
    Router::new().route(CHANNEL,post(handle)).route(BRIEF,post(handle)).route(APK,get(handle))
}
async fn handle(State(h):State<Hub>,req:Request)->Response{
    match call(h.port,req).await{
        Ok(r)=>r,
        Err(e)=>reply(Err(e)).into_response()
    }
}
async fn call(port:u16,req:Request)->Result<Response>{
    if !crate::sessions::local(req.headers()){return Err(DENIED)}
    if req.uri().query().is_some(){return Err(BAD)}
    let (id,path,secs)=match (req.method().as_str(),req.uri().path()){
        ("POST",CHANNEL)=>("signal-hud","/channel",6),
        ("POST",BRIEF)=>("hud-studio","/hub-brief",7),
        ("GET",APK)=>("hud-studio","/signal-hud-android.apk",60),
        _=>return Err(BAD)
    };
    let (parts,body)=req.into_parts();
    let data=tokio::time::timeout(Duration::from_secs(3),to_bytes(body,2048)).await
        .map_err(|_|BAD)?.map_err(|_|BAD)?;
    if path!="/channel"&&!data.is_empty(){return Err(BAD)}
    let app=all().await.into_iter().find(|a|a["id"]==id).ok_or(UNKNOWN)?;
    let mut url=entry::local(&app).ok_or(DENIED)?;
    if url.port()==Some(port){return Err(DENIED)}
    url.set_host(Some("127.0.0.1")).map_err(|_|DENIED)?;
    url.set_path(path);
    let http=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(secs)).build().map_err(|_|FAILED)?;
    let h=&parts.headers;
    let flag=|key:&str|h.get_all(key).iter().count()==1&&h[key]=="1";
    let (send,home)=match path{
        "/channel" if flag("x-signal")=>{
            let input=channel::input(h,&data)?;
            (http.post(url).header("x-signal","1").json(&input),input["op"]=="home")
        },
        "/hub-brief" if flag("x-signal")&&flag("x-studio")=>
            (http.post(url).header("x-signal","1").header("x-studio","1"),false),
        _ if parts.uri.path()==APK=>(http.get(url),false),
        _=>return Err(BAD)
    };
    response::read(send.send().await.map_err(|_|FAILED)?,parts.uri.path(),home).await
}
