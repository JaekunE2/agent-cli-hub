use super::Hub;
pub(crate) mod rows;
mod remote;
mod projects;
mod recovery;
pub use remote::relay_overview;
use axum::extract::Query;
use axum::{extract::State,http::{HeaderMap,StatusCode},Json};
use serde_json::{Value,json};
use std::{process::id,sync::atomic::Ordering::SeqCst};
type Reply=(StatusCode,Json<Value>);
fn conflict()->Reply{
    (StatusCode::CONFLICT,Json(json!({"ok":false,"error":"Hub or terminal state changed"})))
}
pub async fn identity(State(h):State<Hub>,headers:HeaderMap)->Reply{
    if headers.contains_key("origin"){
        return (StatusCode::FORBIDDEN,Json(json!({"error":"Local launcher only."})))
    }
    (StatusCode::OK,Json(json!({"pid":id(),"ptyPid":h.host.pid,"ptyPort":h.host.port})))
}
pub async fn overview(State(h):State<Hub>,Query(q):Query<std::collections::HashMap<String,String>>,headers:HeaderMap)->Reply{
    if !crate::sessions::local(&headers){return relay_overview(h,q,false).await}
    let t_total=std::time::Instant::now();
    let t_pty=std::time::Instant::now();
    let Ok((mut terms,stream))=h.host.display(&h.auth.token).await else{
        recovery::lost();
        return (StatusCode::SERVICE_UNAVAILABLE,Json(json!({"error":"PTY unavailable"})))
    };
    h.host.observe_models(&h.auth.token,&mut terms);
    let pty_ms=t_pty.elapsed().as_millis() as u64;
    tokio::task::spawn_blocking(move||{
    let t_dec=std::time::Instant::now();
    let (terms,available)=super::seen::decorate(terms);
    let attention=super::attention::list(true);
    let mut body=json!({
        "pluginState":crate::web::mobile::state(true),
        "attentionAvailable":attention.is_some(),"attention":attention.unwrap_or_default(),
        "features":{"sessionGroupFolders":true,"terminalKinds":crate::launch::terminal_kinds(),"localLlm":crate::local_llm::available(),"hibernation":h.host.lifecycle,"gitTargetReview":true,"agy":h.dashboard.agy,"projectRequests":true,
            "projectPlanApproval":true,"projectExecutionV3":true,"projectApiTasks":true,
            "projectAutoModel":true,"freshProjectRetry":h.host.project,"projectWiki":true,"projectWikiV2":true,"sessionIsolation":h.host.launch,"launchReceipts":h.host.launch,"codexChildLaunch":h.host.launch,"deliveryReceipts":h.host.chat,"deliveryLookup":h.host.chat,"receiptPolling":h.host.chat,"streamReceipts":stream,"manualUnread":available,"sharedReadReceipts":available,"completionBatch":available},
        "services":{"usage":h.dashboard.overview(),"hub":{"ok":true,"port":h.port,"pid":id(),"runtime":"rust"},
                    "ptyHost":{"ok":true,"pid":h.host.pid,"port":h.host.port}},
        "uiRevision":crate::web::revision(),"terms":[],"consoles":[],"live":[],"activeApiChats":[]
    });
    body["terms"]=Value::Array(terms);
    body["services"]["hub"]["recovery"]=recovery::observe(&h,&body["terms"]);
    body["services"]["hub"]["lastError"]=crate::diagnostics::latest();
    crate::sessions::decorate(&mut body,q.get("groups"),false);
    projects::decorate(&mut body);
    let decorate_ms=t_dec.elapsed().as_millis() as u64;
    let total_ms=t_total.elapsed().as_millis() as u64;
    let slow_reason=if total_ms>=200{json!(if pty_ms>=decorate_ms{"PTY 조회"}else{"세션 집계"})}else{Value::Null};
    body["timing"]=json!({"ptyMs":pty_ms,"decorateMs":decorate_ms,"totalMs":total_ms,"slowReason":slow_reason});
    if let Some(previous)=q.get("rows"){rows::pack("overview",&mut body,previous);}
    (StatusCode::OK,Json(body))
    }).await.unwrap_or_else(|_|conflict())
}
async fn readiness(h:&Hub)->Value{
    let info=h.host.info(&h.auth.token).await.unwrap_or(Value::Null);
    crate::activity::report(&info)
}
pub async fn guard(State(h):State<Hub>,headers:HeaderMap)->Reply{
    if !crate::sessions::local(&headers){return (StatusCode::FORBIDDEN,Json(json!({"error":"Local only."})))}
    (StatusCode::OK,Json(readiness(&h).await))
}
pub async fn shutdown(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<Value>)->Reply{
    let Some(stop)=b["stopPty"].as_bool() else{return conflict()};
    if headers.contains_key("origin")||headers.get_all("x-ccd-desktop-pid").iter().count()!=1
        ||headers["x-ccd-desktop-pid"]!=id().to_string()||b["ptyPid"]!=h.host.pid
        ||h.stopping.swap(true,SeqCst){return conflict()}
    // Once admitted, finish the check even if the launcher disconnects.
    tokio::spawn(async move{
        let mut gate=Restart{hub:&h,done:false};
        let reply=try_stop(&h,stop).await;
        gate.done=reply.0.is_success();
        reply
    }).await.unwrap_or_else(|_|conflict())
}
struct Restart<'a>{hub:&'a Hub,done:bool}
impl Drop for Restart<'_>{
    fn drop(&mut self){
        if !self.done{
            crate::store::package::reopen();
            self.hub.stopping.store(false,SeqCst);
        }
    }
}
async fn try_stop(h:&Hub,stop:bool)->Reply{
    let mut report=readiness(h).await;
    if report["safeToRestart"]!=true{
        report["ok"]=false.into();
        return (StatusCode::CONFLICT,Json(report))
    }
    if !crate::store::package::stop(){
        return (StatusCode::CONFLICT,Json(json!({"ok":false,"error":"앱 실행, 설치, 업데이트 또는 내보내기가 진행 중입니다."})))
    }
    if stop&&h.host.stop(&h.auth.token).await.is_err(){return conflict()}
    let _=h.stop.send(true);
    (StatusCode::OK,Json(json!({"ok":true})))
}
