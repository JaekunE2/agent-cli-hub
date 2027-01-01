use super::{Hub,Value,json};
use axum::{extract::{Query,State,OriginalUri},http::{Uri,StatusCode},Json};
use base64::{Engine,engine::general_purpose::STANDARD};
use crate::{read,stream};

fn reply(m:&Value,status:u16,body:Value)->String{
    json!({"type":"http_res","reqId":m["reqId"],"status":status,
        "headers":{"content-type":"application/json"},
        "body":STANDARD.encode(body.to_string())}).to_string()
}
pub fn error(m:&Value,status:u16)->String{
    reply(m,status,json!({"ok":false,"error":"Relay request rejected"}))
}
fn body(m:&Value)->Result<Value,u16>{
    let raw=STANDARD.decode(m["body"].as_str().ok_or(400u16)?).map_err(|_|400u16)?;
    if raw.len()>2097152{return Err(413)}
    serde_json::from_slice(&raw).map_err(|_|400u16)
}
async fn route(h:Hub,m:&Value)->Result<(StatusCode,Json<Value>),u16>{
    let path=m["path"].as_str().ok_or(400u16)?;
    if !path.starts_with('/')||path.len()>8192||path.contains(['\\','#']){return Err(400)}
    let uri=path.parse::<Uri>().map_err(|_|400u16)?;
    let method=m["method"].as_str().ok_or(400u16)?;
    match (method,uri.path()){
        ("POST","/api/transcript/verification") if m["role"]=="full"=>{
            let encoded=m["body"].as_str().ok_or(400u16)?;
            if encoded.len()>400000{return Err(413)}
            Ok(crate::projects::details::verification::artifact::run(h,body(m)?,true).await)
        }
        ("GET",path) if m["role"]=="full"&&(path=="/api/transcript/behavior-verification"||
            path.starts_with("/api/apps/")&&path.ends_with("/behavior-verification"))=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            let id=path.strip_prefix("/api/apps/").and_then(|s|s.strip_suffix("/behavior-verification")).map(str::to_owned);
            Ok(crate::checks::read(id,q,true).await)
        }
        ("GET",path) if m["role"]=="full"&&path.starts_with("/api/sessions/")&&path.ends_with("/folders")=>{
            let key=path.strip_prefix("/api/sessions/").and_then(|s|s.strip_suffix("/folders")).ok_or(400u16)?;
            let key=percent_encoding::percent_decode_str(key).decode_utf8().map_err(|_|400u16)?;
            if key.is_empty()||key.contains(['/', '\\']){return Err(400)}
            Ok(crate::workspace::summary(h,&key).await)
        }
        ("GET"|"PUT",path) if m["role"]=="full"&&path.starts_with("/api/sessions/")&&path.ends_with("/checks")=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            let b=if method=="PUT"{Some(body(m)?)}else{None};
            Ok(crate::sessions::checks::run(h,path,q,b).await)
        }
        ("GET"|"POST"|"DELETE",path) if m["role"]=="full"&&path.strip_prefix("/api/projects/")
            .and_then(|s|s.split_once('/')).is_some_and(|(_,p)|p=="collab"||p.starts_with("collab/"))=>{
            let Query(q)=Query::<std::collections::HashMap<String,String>>::try_from_uri(&uri).map_err(|_|400u16)?;
            let b=if method=="POST"{Some(body(m)?)}else{None};
            Ok(crate::projects::plan::collab(h,path,json!(q),b,method,true).await)
        }
        ("POST","/api/projects/improvement") if m["role"]=="full"=>{
            Ok(crate::projects::plan::improvement(h,body(m)?,true).await)
        }
        ("POST","/api/projects/autopilot/complete") if m["role"]=="full"=>{
            let (status,Json(mut value))=crate::projects::plan::review_task(h.clone(),body(m)?,true).await;
            crate::library::remote::redact(&mut value,&h.auth.token);
            Ok((status,Json(value)))
        }
        ("POST","/api/switch") if m["role"]=="full"=>
            Ok(crate::lifecycle::switching::run(h,body(m)?,true).await),
        ("POST","/api/transcript/fork"|"/api/transcript/edit") if m["role"]=="full"=>
            Ok(crate::history::branches::run(h,uri.path().ends_with("/edit"),body(m)?,true).await),
        ("POST","/api/playbook/draft") if m["role"]=="full"=>{
            let (status,Json(mut value))=crate::snippets::playbook::make(h,body(m)?).await;
            crate::relay::redact(&mut value);
            Ok((status,Json(value)))
        }
        ("POST","/api/shared-library"|"/api/transcript/sidechat") if m["role"]=="full"=>
            Ok(crate::library::remote(h,uri.path(),body(m)?).await),
        ("POST","/api/term/hibernate"|"/api/term/wake"|"/api/term/discard-unused"|"/api/term/cleanup"|"/api/term/close") if m["role"]=="full"=>
            Ok(crate::lifecycle::run(h,uri.path(),body(m)?,true).await),
        ("GET","/api/term/children") if m["role"]=="full"=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::lifecycle::child_summary(h,q,true).await)
        }
        ("POST","/api/mini-note") if m["role"]=="full"=>Ok(crate::mini::sync(Json(body(m)?)).await),
        ("GET","/api/slash-commands") if m["role"]=="full"=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            let (status,Json(mut data))=crate::snippets::slash(h.clone(),q).await;
            crate::library::remote::redact(&mut data,&h.auth.token);
            Ok((status,Json(data)))
        }
        ("GET"|"POST","/api/local-llm/servers"|"/api/slash-snippets"|"/api/project-memory"|"/api/structured-chat") if m["role"]=="full"=>{
            let b=if method=="POST"{Some(body(m)?)}else{None};
            match uri.path(){
                "/api/structured-chat"=>{
                    let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
                    Ok(crate::structured::run(h,q,b,true).await)
                }
                "/api/project-memory"=>Ok(crate::project_memory::run(h,false,b).await),
                "/api/slash-snippets"=>Ok(crate::snippets::run(b).await),
                _=>{
                    let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
                    Ok(crate::local_llm::run(q,b,true).await)
                }
            }
        }
        ("GET","/api/session/edit-overlaps"|"/api/git/target"|"/api/git/workspace"|"/api/git/review"|"/api/git/last-turn"|"/api/git/history"|"/api/git/commit-files"|"/api/git/diff") if m["role"]=="full"=>{
            let Query(q)=Query::<std::collections::HashMap<String,String>>::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::git_review::serve(h,uri.path(),json!(q),true,false).await)
        }
        ("POST","/api/git/checkpoint"|"/api/git/checkpoint/restore"|"/api/git/revert-file"|"/api/git/worktree/remove"|"/api/git/worktree/prune-safe"|"/api/git/session"|"/api/git/range"|"/api/git/stage"|"/api/git/unstage"|"/api/git/commit-message"|"/api/git/commit"|"/api/git/push") if m["role"]=="full"=>
            Ok(crate::git_review::serve(h,uri.path(),body(m)?,true,true).await),
        ("GET"|"POST","/api/plugins/mobile-web/push")=>Ok(crate::push::remote(&h,m).await),
        ("POST","/api/upload") if m["role"]=="full"=>crate::upload::remote(&uri,m).await,
        ("GET","/api/git/ci"|"/api/projects/ci") if m["role"]=="full"=>{
            let Query(q)=Query::<std::collections::HashMap<String,String>>::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::projects::plan::forge_read(h,uri.path(),json!(q)).await)
        }
        ("GET","/api/projects/floorplan") if m["role"]=="full"=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::projects::floorplan::remote(h,q).await)
        }
        ("GET","/api/projects/candidates") if m["role"]=="full"=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::projects::compare::remote(h,q).await)
        }
        ("GET","/api/projects/git") if m["role"]=="full"=>{
            let Query(q)=Query::<std::collections::HashMap<String,String>>::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::projects::plan::inspect(h,json!(q),true).await)
        }
        ("GET","/api/projects/version-release"|"/api/projects/version-summary"|"/api/projects/version-results"|"/api/projects/leader"|"/api/projects/task-chat-status"|"/api/projects/task-chat"|"/api/projects/task-reply"|"/api/projects/task-result"|"/api/projects/behavior-verification") if m["role"]=="full"=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::projects::details::read(h,uri.path(),q,true).await)
        }
        ("POST","/api/calendar/event"|"/api/calendar/event/delete"|"/api/calendar/task"|"/api/calendar/task/add") if m["role"]=="full"=>{
            Ok(crate::dashboard::home::run(h,uri.path(),Some(body(m)?),true).await)
        }
        ("POST","/api/projects/task-reply") if m["role"]=="full"=>{
            Ok(crate::projects::details::reply::post(h,body(m)?).await)
        }
        ("POST",path @ ("/api/projects/start"|"/api/projects/leader"|"/api/projects/plan"|"/api/projects/subtasks"))
            if m["role"]=="full"&&uri.query().is_some()=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            let device=m["deviceId"].as_str().unwrap_or("");
            Ok(crate::projects::plan::requests::post(h,path,q,body(m)?,Some(device)).await)
        }
        ("POST","/api/projects/leader") if m["role"]=="full"=>Ok(crate::projects::plan::remote_leader(h,body(m)?).await),
        ("GET","/api/projects/plan/status") if m["role"]=="full"=>Ok(crate::projects::plan::remote(h,uri.path(),Value::Null).await),
        ("POST","/api/projects/plan"|"/api/projects/plan/cancel"|"/api/projects/subtasks") if m["role"]=="full"=>Ok(crate::projects::plan::remote(h,uri.path(),body(m)?).await),
        ("GET","/api/projects")=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::projects::load(h,q,Some(m["role"]=="full")).await)
        }
        ("POST","/api/projects"|"/api/projects/lifecycle"|"/api/projects/start") if m["role"]=="full"=>{
            Ok(crate::projects::remote::write(h,uri.path(),body(m)?).await)
        }
        ("GET","/api/ui-prefs")=>Ok(crate::settings::relay(h,None).await),
        ("POST","/api/ui-prefs") if m["role"]=="full"=>Ok(crate::settings::relay(h,Some(body(m)?)).await),
        ("GET","/api/relay/status")=>{
            let (cfg,_)=h.relay.snapshot().ok_or(503u16)?;
            let mut summary=super::remote::summary(&cfg);
            summary["canManage"]=json!(false);
            Ok((StatusCode::OK,Json(summary)))
        }
        ("GET","/api/chat-progress")=>{
            let Query(q)=Query::<std::collections::HashMap<String,String>>::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::history::smart::run(h,json!(q),false).await)
        }
        ("GET","/api/gemini-chat")=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::history::gemini_serve(q,true).await)
        }
        ("GET","/api/session/archive") if m["role"]=="full"=>Ok(crate::sessions::archive::api::run(h,None,true).await),
        ("GET","/api/session-groups")|
        ("GET","/api/session/traces"|"/api/session/reference"|"/api/session-groups/note"|"/api/session-groups/wiki"|"/api/project-wiki") if m["role"]=="full"=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::sessions::run(h,uri.path(),q,None,true).await)
        }
        ("POST","/api/session/archive"|"/api/transcript/title"|"/api/session-groups"|"/api/favorites"|"/api/session/reference"|"/api/session-groups/note"|"/api/session-groups/wiki"|"/api/project-wiki")
            if m["role"]=="full"=>{
            let body=body(m)?;
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            if uri.path()=="/api/session/archive"{return Ok(crate::sessions::archive::api::run(h,Some(body),true).await)}
            Ok(crate::sessions::run(h,uri.path(),q,Some(body),true).await)
        }
        ("GET","/api/transcript/work-diff") if m["role"]=="full"=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::history::work::run(h,q).await)
        }
        ("GET","/api/transcript/questions"|"/api/session/subagents"|"/api/session/subagent-detail"|"/api/hooks/events")=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::history::extras::serve(h,uri.path(),q,true).await)
        }
        ("GET","/api/projects/accounts") if m["role"]=="full"=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            crate::dashboard::warm_accounts(&h).await;
            Ok(crate::store::accounts::relay(q,h.dashboard.agy).await)
        }
        ("GET","/api/projects/cli-options") if m["role"]=="full"=>Ok(crate::projects::options::relay_catalog().await),
        ("GET","/api/switch/candidates") if m["role"]=="full"=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::projects::options::candidates::read(h,q,true).await)
        }
        ("GET","/api/recent"|"/api/transcript")=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::history::serve_for(q,uri.path()=="/api/transcript",true,Some(&h)).await)
        }
        ("GET","/api/smart/health")=>{
            Ok(crate::smart_health::get(State(h),Query::try_from_uri(&uri).map_err(|_|400u16)?).await)
        }
        ("GET","/api/overview")=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::desktop::relay_overview(h,q,m["role"]=="full").await)
        }
        ("GET","/api/term/read")=>{
            let (code,Json(mut row))=read::screen(State(h),Query::try_from_uri(&uri).map_err(|_|400u16)?).await;
            super::redact(&mut row);
            Ok((code,Json(row)))
        }
        ("GET","/api/term/stream")=>Ok(stream::read(State(h),Query::try_from_uri(&uri).map_err(|_|400u16)?).await),
        ("GET","/api/term/chat-queue") if m["role"]=="full"=>{
            let Query(q)=Query::<std::collections::HashMap<String,String>>::try_from_uri(&uri).map_err(|_|400u16)?;
            Ok(crate::chat::run(h,"list",json!(q),false).await)
        }
        ("GET","/api/console/read") if m["role"]=="full"=>{
            let Query(q)=Query::try_from_uri(&uri).map_err(|_|400u16)?;
            let (status,Json(mut value))=crate::chat::console::frame(h,q,true).await;
            crate::relay::redact(&mut value);
            Ok((status,Json(value)))
        }
        ("POST","/api/console/send") if m["role"]=="full"=>Ok(crate::chat::run(h,"console-send",body(m)?,false).await),
        ("POST","/api/term/new"|"/api/term/launch"|"/api/term/send"|"/api/term/delivery"|"/api/console/delivery"|"/api/term/chat-queue") if m["role"]=="full"=>{
            let body=body(m)?;
            if matches!(uri.path(),"/api/term/new"|"/api/term/launch"){
                return Ok(crate::launch::run(h,body,uri.path()=="/api/term/new",uri.query()==Some("poll=1"),true).await)
            }
            let action=match uri.path(){"/api/term/send"=>"send","/api/term/delivery"=>"receipt","/api/console/delivery"=>"console-receipt",_=>"change"};
            if action=="send"&&!body["cooperate"].is_null()&&body["cooperate"]!=false&&body["cooperate"]!=""{return Err(403)}
            Ok(crate::chat::run(h,action,body,uri.query()==Some("poll=1")).await)
        }
        ("POST","/api/term/stream"|"/api/term/seen"|"/api/term/unread"|"/api/attention/seen"|"/api/chat-progress") if m["role"]=="full"=>{
            let body=body(m)?;
            if uri.path()=="/api/chat-progress"{Ok(crate::history::smart::run(h,body,true).await)}
            else if uri.path()=="/api/attention/seen"{Ok(crate::attention::mark(State(h),Json(body)).await)}
            else if uri.path()=="/api/term/stream"{Ok(stream::input(h,body).await)}
            else{Ok(crate::seen::write(State(h),OriginalUri(uri),Json(body)).await)}
        }
        ("GET",_) if m["role"]=="full"=>super::dashboard::read(h,&uri).await,
        _=>Err(403),
    }
}
pub fn asset(m:&Value)->bool{
    m["method"]=="GET"&&m["path"].as_str().is_some_and(|p|p.starts_with('/')&&!p.starts_with("/api/"))
}
pub async fn handle(h:Hub,m:Value)->String{
    let start=std::time::Instant::now();
    let at=crate::usage::millis();
    let path=m["path"].as_str().unwrap_or("").split('?').next().unwrap_or("");
    let kind=match path{
        "/"|"/hub-bundle.js"|"/hub-bundle.css"|"/api/overview"|"/api/recent"|"/api/transcript"=>path,
        _ if path.starts_with("/api/")=>"api",_=>"asset",
    };
    let (status,out)=dispatch(h.clone(),&m).await;
    let mut log=h.relay.recent.lock().unwrap();
    if log.len()==80{log.pop_front();}
    log.push_back(json!({"at":at,"kind":kind,"ms":start.elapsed().as_millis(),"status":status}));
    out
}
async fn dispatch(h:Hub,m:&Value)->(u16,String){
    let _writing=if m["method"]!="GET"{
        let Some(lease)=crate::activity::begin(&h,"원격 요청")else{return (503,error(m,503))};
        Some(lease)
    }else{None};
    if m["path"].as_str().is_some_and(|p|matches!(p.split('?').next(),Some("/api/hud-control"|"/api/test-device"))){
        return crate::device::relay::handle(m).await.unwrap_or_else(|n|(n,error(m,n)))
    }
    if m["method"]=="GET"&&m["role"]=="full"&&m["path"].as_str().is_some_and(|v|
        v.starts_with("/api/netdrive/")||matches!(v.split('?').next(),Some("/api/plugins/requests"|"/api/webapps"))){
        return crate::plugins::relay::read(h,m).await.unwrap_or_else(|n|(n,error(m,n)))
    }
    if m["path"].as_str().is_some_and(|p|matches!(p.split('?').next(),Some("/api/projects/refs"|"/api/projects/refs/file"|"/api/projects/contract"))){
        return crate::projects::refs::remote(h,m).await.unwrap_or_else(|n|(n,error(m,n)))
    }
    if m["path"].as_str().is_some_and(|v|v.starts_with("/api/code/")||matches!(v.split('?').next(),Some("/api/artifacts"|"/api/artifacts/hide"|"/api/artifact-file"|"/api/artifact-reviews"))){
        return crate::code::remote(h,m).await.unwrap_or_else(|n|(n,error(m,n)))
    }
    if m["method"]=="POST"{
        if let Some(path)=m["path"].as_str().filter(|p|p.len()<=8192&&p.starts_with("/api/converter-kit?")&&!p.contains(['\\','#'])){
            if let Ok(uri)=path.parse::<Uri>(){
                return match crate::dashboard::home::converter::remote(m,&uri).await{
                    Ok(reply)=>(200,reply),
                    Err(status)=>(status.as_u16(),error(m,status.as_u16()))
                }
            }
        }
    }
    if m["method"]=="GET"{
        if let Some(path)=m["path"].as_str().filter(|p|p.starts_with('/')&&p.len()<=8192&&!p.contains(['\\','#'])){
            if path.split('?').next()==Some("/api/events"){
                return (204,json!({"type":"http_res","reqId":m["reqId"],"status":204,"headers":{},"body":""}).to_string())
            }
            if !path.starts_with("/api/"){
                if let Ok(uri)=path.parse::<Uri>(){
                    if let Some(reply)=crate::web::relay::handle(&uri,m,&h.auth).await{return reply}
                }
                let code=if path=="/"{503}else{404};
                return (code,error(m,code))
            }
        }
    }
    match route(h,m).await{
        Ok((status,Json(body)))=>(status.as_u16(),reply(m,status.as_u16(),body)),
        Err(code)=>(code,error(m,code)),
    }
}
