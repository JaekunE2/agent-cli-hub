use super::*;
pub(super) async fn send(c:&Client,a:&Args,t:&V)->Result<()>{
    if own(c,t){return Err("현재 세션에는 입력할 수 없습니다.".into())}
    if !t["exited"].is_null()||t["hibernation"]==true||t["restoring"]==true{
        return Err("접근할 수 있는 실행 중인 터미널을 선택하세요.".into())
    }
    let mut b=json!({"id":t["id"],"expectedStartedAt":t["startedAt"]});
    if !text(&t["sessionId"]).is_empty(){b["expectedSessionId"]=t["sessionId"].clone()}
    if a.pos(0)=="keys"{
        if a.words.len()<3{return Err("보낼 키를 지정하세요.".into())}
        b["keys"]=json!(a.words[2..])
    }else{
        let message=a.words[2..].join(" ");
        let submit=!a.has("no-enter");
        if message.is_empty()&&!submit{return Err("전송할 내용이 없습니다.".into())}
        if a.has("immediate")&&a.has("resend"){return Err("즉시 전송과 재전송은 함께 지정할 수 없습니다.".into())}
        if !a.has("force")&&(screen::blocked(t)||screen::blocked(&screen::get(c,t,25).await?)){
            return Err("먼저 터미널에서 입력 대기 항목을 확인하세요.".into())
        }
        if message.is_empty(){b["keys"]=json!(["enter"])}
        else{
            let wait=submit&&!text(&t["agent"]).is_empty()&&!a.has("immediate")&&!a.has("force");
            let queue=wait&&t["agent"]=="codex"&&!a.has("clear-draft")&&!a.has("resend")&&!message.trim_start().starts_with('/');
            b["text"]=message.into();
            b["submit"]=submit.into();
            if wait{b["waitForReady"]=true.into()}
            if queue{b["queueIfBusy"]=true.into()}
            if submit{b["deliveryId"]=launch::uuid()?.into()}
            for (k,v) in [("immediate","immediate"),("clear-draft","clearDraft"),("resend","resendIfMissing")]{
                if a.has(k){b[v]=true.into()}
            }
        }
    }
    let mut r=c.post("/api/term/send",b.clone()).await?;
    if b["deliveryId"].is_string(){r["deliveryId"]=b["deliveryId"].clone()}
    let status=if r["queued"]==true{"전송 대기"}else{"터미널 입력 접수"};
    output(a,&r,&format!("{status} · {}",label(t)));
    Ok(())
}

