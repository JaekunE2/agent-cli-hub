use super::*;
use std::{net::SocketAddr,time::Duration};
mod endpoint;
mod probe;
mod runs;

fn blocked()->Fail{fail(Code::CONFLICT,"앱이 실행 중이거나 포트 상태가 불명확합니다. 중지 후 다시 시도하세요.")}

// Checking ownership by binding avoids the long TCP refusal delay on Windows.
fn free(addr:SocketAddr)->bool{std::net::TcpListener::bind(addr).is_ok()}

pub(super) fn idle(old:&V,new:&V)->Result<(),Fail>{
    let mut checked=Vec::new();
    for app in [old,new]{
        for addr in endpoint::addresses(app).ok_or_else(blocked)?{
            if !checked.contains(&addr){
                if !free(addr){return Err(blocked())}
                checked.push(addr);
            }
        }
    }
    Ok(())
}

pub async fn status(h:HeaderMap,axum::extract::Path(id):axum::extract::Path<String>)->Reply{
    local(&h)?;
    let store=disk::load().await?;
    let app=rows(&store["apps"]).iter().find(|a|a["id"]==id)
        .ok_or_else(||fail(Code::NOT_FOUND,"등록되지 않은 앱입니다."))?;
    let runs=runs::load(id).await?;
    let mut result=json!({"state":"inactive","runningVersion":null,"failureKind":null});
    if app["type"]=="url"{
        result["state"]=json!("external");
        let mut seen=None;
        for addr in endpoint::addresses(app).unwrap_or_default(){
            match probe::check(app,addr).await{
                probe::State::Available(version)=>{
                    result["state"]=json!("available");
                    result["runningVersion"]=json!(version);
                    seen=None;
                    break
                }
                probe::State::Closed=>result["state"]=json!("inactive"),
                probe::State::Occupied=>seen=Some(addr.port()),
            }
        }
        if let Some(port)=seen{
            result["state"]=json!("startFailed");
            result["failureKind"]=json!("port");
            result["port"]=json!(port.to_string())
        }
    }
    runs::attach(&mut result,rows(&runs));
    Ok(Json(result))
}

pub(super) async fn started(app:&V)->Result<(),Fail>{
    let addresses=endpoint::addresses(app).ok_or_else(blocked)?;
    if addresses.is_empty(){return Ok(())}
    let expected=text(&app["version"]).trim_start_matches(['v','V']);
    let check=async{
        loop{
            for &addr in &addresses{
                if let probe::State::Available(v)=probe::check(app,addr).await{
                    if expected.is_empty()||v.as_ref().is_none_or(|s|s.trim_start_matches(['v','V'])==expected){return}
                }
            }
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
    };
    tokio::time::timeout(Duration::from_secs(8),check).await
        .map_err(|_|fail(Code::BAD_GATEWAY,"앱 시작 후 포트와 실행 버전을 확인할 수 없습니다."))
}
