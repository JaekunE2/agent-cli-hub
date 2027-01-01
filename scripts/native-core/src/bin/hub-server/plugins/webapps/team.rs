use super::*;
use subtle::ConstantTimeEq;
mod assets;
mod transport;
#[cfg(test)]
mod tests;
const UNAVAILABLE:Failure=(Code::BAD_GATEWAY,"통합 AI에 연결할 수 없습니다. AI Relay 앱의 실행 상태와 버전을 확인하세요.");
const REFUSED:Failure=(Code::BAD_GATEWAY,"AI Relay 앱 1.0.4 이상의 실행 상태를 확인하세요. 작업을 전송하지 않았습니다.");

fn registered(apps:&[V])->bool{
    let a=apps.iter().find(|a|a["id"]=="ai-relay").or_else(||apps.iter().find(|a|a["aiRelay"]==true));
    a.is_some_and(|a|a["storeApp"]==true&&a["aiRelay"]==true&&a["enabled"]!=false&&
        matches!(text(&a["url"]),"http://127.0.0.1:4792/"|"http://127.0.0.1:4792"))
}

pub(super) async fn page(uri:&Uri)->Option<Response>{assets::page(uri).await}

fn input(b:&V)->Result<String>{
    if !matches!(text(&b["action"]),"integrated"|"mission"|"direct")||
        !b["value"].is_object()||!b.as_object().is_some_and(|m|m.len()==2){return Err(BAD)}
    let body=b.to_string();
    if body.len()>60_000{return Err(BAD)}
    Ok(body)
}

pub(super) async fn call(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    let key=&h.auth.token;
    if !crate::sessions::local(&headers)||h.port==4792||key.is_empty()||
        !headers.get("x-token").is_some_and(|v|bool::from(v.as_bytes().ct_eq(key.as_bytes())))||
        !registered(&all().await){return reply(Err(DENIED))}
    let body=match input(&b){Ok(v)=>v,Err(e)=>return reply(Err(e))};
    let seconds=if b["action"]=="mission"&&b["value"]["op"].is_string(){62}else{10};
    match tokio::time::timeout(std::time::Duration::from_secs(seconds),transport::send(4792,h.port,key,body)).await{
        Ok(Ok(result))=>result,
        Ok(Err(e))=>reply(Err(e)),
        Err(_)=>reply(Err(UNAVAILABLE))
    }
}
