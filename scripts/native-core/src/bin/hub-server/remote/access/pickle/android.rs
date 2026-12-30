use super::*;
mod device;
use device::Device;
mod config;
mod guard;
mod agent;
mod flow;
mod bridge;
mod read;
mod writes;
mod lock;
use bridge::Bridge;
const BUSY:Error=(Code::CONFLICT,"기기 작업이 진행 중입니다.");
const GUIDE:&str="ccd pickle phone devices · ccd pickle phone GET /info --device ID · GET /ui?compact=1 · GET /screen.jpg?w=360 · POST /tap {\"i\":1} · POST /key {\"key\":\"back\"}. 먼저 허브에서 등록된 기기의 사용을 승인하세요. 결제·계정·메시지·기타 민감 동작은 기기에서 직접 확인하세요.";
type Params=HashMap<String,String>;
pub(super) async fn local(h:&Hub,uri:&Uri,m:Method,x:&HeaderMap,raw:Bytes)->Response{
    let Some(p)=uri.path().strip_prefix("/api/plugins/pickle/android")else{return respond(Err(ABSENT))};
    let op=p.trim_matches('/');
    if raw.len()>2<<20||!raw.is_empty()&&raw.windows(h.auth.token.len()).any(|w|w==h.auth.token.as_bytes()){return respond(Err(DENY))}
    let Ok(Query(q))=Query::<Params>::try_from_uri(uri)else{return respond(Err(INVALID))};
    let typ=header(x,"content-type").split(';').next().unwrap_or("");
    if op.ends_with("/push")&&typ=="application/octet-stream"&&m==Method::POST{
        return writes::push(h,op,&q,raw).await.unwrap_or_else(|e|respond(Err(e)))
    }
    let b=if m==Method::POST{
        if typ!="application/json"||raw.len()>262144{return respond(Err(INVALID))}
        match serde_json::from_slice::<V>(&raw){Ok(v) if v.is_object()=>v,_=>return respond(Err(INVALID))}
    }else{V::Null};
    if op=="approve"&&m==Method::POST{return respond(config::approve(&b))}
    if m==Method::GET&&matches!(op,""|"devices"){return respond(config::list())}
    if m==Method::GET&&op=="guide"{
        return ([("cache-control","private,no-store")],GUIDE).into_response()
    }
    route(h,&m,op,&q,&b,None).await.unwrap_or_else(|e|respond(Err(e)))
}
mod route;
pub(super) use route::route;
