use super::*;
mod validate;
mod prompt;
fn smart(h:&Hub,b:&V)->String{
    if b["nativeSlash"]==true||b["text"].as_str().is_some_and(|s|s.trim_start().starts_with('/')){
        if let Some(sid)=b["expectedSessionId"].as_str(){crate::history::smart::reset_rule(sid)}
        return String::new()
    }
    if b["submit"]!=true||b["interactiveReply"]==true||!b["text"].is_string()||
        b["expectedSessionId"].as_str().is_some_and(|id|!crate::history::smart::enabled(h,id)){return String::new()}
    let Ok(key)=crate::auth::random()else{return String::new()};
    crate::history::smart::terminal(b,&key[..24])
}
pub(super) async fn request(h:Hub,op:&str,mut b:V,receipt:Option<(String,String)>)->Reply{
    if !h.host.chat{return fail("PTY_UPDATE","연결된 터미널 호스트에서 채팅 전송을 지원하지 않습니다.")}
    let mut collaboration=None;
    if op=="send"{
        if let Err(e)=validate::send(&b){return e}
        collaboration=crate::structured::cooperate::prepare(&h,&b).await;
        if b.get("expectedApprovalId").is_some()&&!h.host.approval{
            return fail("APPROVAL_CHANGED","터미널에서 현재 승인 요청을 확인하세요.")
        }
        let memory=crate::project_memory::context(&h,&b).await;
        let hub=h.clone();
        b=match tokio::task::spawn_blocking(move||{
            let field=if b["expectedSessionId"].is_string(){"_suffix"}else{"_freshSuffix"};
            b[field]=json!(memory+&smart(&hub,&b));
            if b["submit"]==true{prompt::prepare(&hub,b)}else{Ok(b)}
        }).await{Ok(Ok(v))=>v,Ok(Err(e))=>return e,Err(_)=>return disk::storage()};
        let id=if let Some((key,proof))=receipt{
            b["_proof"]=json!(proof);
            key
        }else if let Ok(key)=crate::auth::random(){key}else{return disk::storage()};
        b["_queueId"]=json!(format!("delivery-{id}"));
    }
    if op=="change"{
        if b.get("_prompt").is_some(){return fail("INVALID_INPUT","대기 메시지 형식을 확인하세요.")}
        if b["action"]=="edit"{
            let hub=h.clone();
            b=match tokio::task::spawn_blocking(move||prompt::prepare(&hub,b)).await{
                Ok(Ok(v))=>v,Ok(Err(e))=>return e,Err(_)=>return disk::storage()
            };
        }
    }
    let url=format!("http://127.0.0.1:{}/chat-input",h.host.port);
    let capture=if op=="send"{crate::git_review::reply_changes::chat::start(&h,&b).await}else{None};
    let send=h.host.client.post(url).header("x-token",&h.auth.token)
        .json(&json!({"op":op,"request":b})).send().await;
    let Ok(response)=send else{return unknown()};
    let status=response.status();
    if !status.is_success(){crate::git_review::reply_changes::chat::cancel(capture)}
    let Ok(mut body)=response.json::<V>().await else{return unknown()};
    if !body["ok"].is_boolean(){return unknown()}
    if status.is_success(){if let Some(review)=collaboration{review.start(h,&mut body)}}
    (status,Json(body))
}
