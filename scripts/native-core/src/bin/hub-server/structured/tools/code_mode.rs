//! A single read-only RPC batch from the existing local machine client.
//! No listener, code evaluation, forwarding of credentials or GemLatch workspace switch.
use super::*;
use risk::CodeModeRpcPolicy;
mod read;

const DENIED:Fail=(Code::FORBIDDEN,"이 세션에서는 해당 로컬 읽기 요청을 허용하지 않습니다.");
const LIMIT:Fail=(Code::PAYLOAD_TOO_LARGE,"한 번에 32개 이하의 호출과 24KiB 이하의 결과만 허용합니다.");

pub(in crate::structured) async fn post(State(h):State<Hub>,headers:HeaderMap,body:axum::body::Bytes)->Reply{
    let policy=CodeModeRpcPolicy::new(h.auth.token.clone());
    let supplied=headers.get("x-token").and_then(|v|v.to_str().ok()).unwrap_or_default();
    if !crate::sessions::local(&headers)||headers.contains_key("origin")||
        headers.get_all("x-token").iter().count()!=1||!policy.token_ok(supplied){
        return (DENIED.0,Json(json!({"error":DENIED.1})))
    }
    let supplied=supplied.to_owned();
    let result=spawn_blocking(move||run(&body,policy,&supplied)).await.unwrap_or(Err(IO));
    match result{
        Ok(v)=>(Code::OK,Json(v)),
        Err((code,msg))=>(code,Json(json!({"error":CodeModeRpcPolicy::tool_error(msg,&h.auth.token)}))),
    }
}

fn fields(o:&V,keys:&[&str])->bool{
    o.as_object().is_some_and(|m|m.len()==keys.len()&&keys.iter().all(|k|m.contains_key(*k)))
}

fn run(raw:&[u8],policy:CodeModeRpcPolicy,key:&str)->Result<V>{
    let b:V=serde_json::from_slice(raw).map_err(|_|INVALID)?;
    let calls=rows(&b["calls"]);
    if !fields(&b,&["id","settingsRevision","calls"])||calls.is_empty(){return Err(INVALID)}
    if calls.len()>policy.max_tool_calls{return Err(LIMIT)}
    for (i,call) in calls.iter().enumerate(){
        if !fields(call,&["tool","args"]){return Err(INVALID)}
        policy.check_request(key,text(&call["tool"]),raw.len(),i).map_err(|_|DENIED)?;
    }
    static RUNNING:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    let _permit=RUNNING.try_acquire().map_err(|_|CONFLICT)?;
    let (root,scope)=read::scope(&b)?;
    let mut results=Vec::new();
    let mut bytes=64;
    for call in calls{
        let v=read::run(&root,text(&call["tool"]),&call["args"])?;
        let data=scrub::result(v,key);
        bytes+=data.len()+1;
        if bytes>24*1024{return Err(LIMIT)}
        results.push(serde_json::from_str::<V>(&data).map_err(|_|IO)?);
    }
    if read::scope(&b)?!=(root,scope){return Err(CONFLICT)}
    Ok(json!({"ok":true,"results":results}))
}
