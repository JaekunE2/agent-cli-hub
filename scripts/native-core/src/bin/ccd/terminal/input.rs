use super::*;
#[path="../../ptyhost/chat/input/keys.rs"] mod keys;

fn shell(t:&V)->bool{
    text(&t["agent"]).is_empty() && matches!(text(&t["kind"]),"cmd"|"powershell"|"pwsh"|"gitbash"|"ubuntu")
}
fn stream_body(b:&V)->Result<V>{
    let data=if let Some(k)=b["keys"].as_array(){
        keys::encode(k).ok_or("지원하지 않는 터미널 키입니다.")?
    }else{
        let mut data=text(&b["text"]).to_owned();
        if b["submit"]==true{data.push('\r')}
        data
    };
    let mut out=json!({"id":b["id"],"expectedStartedAt":b["expectedStartedAt"],"inputId":unique()?,"data":data});
    if let Some(sid)=b.get("expectedSessionId"){out["expectedSessionId"]=sid.clone()}
    Ok(out)
}
#[test]
fn shells_use_scoped_raw_input(){
    assert!(shell(&json!({"kind":"powershell"})));
    assert!(!shell(&json!({"kind":"cmd","agent":"codex"})));
    assert!(!shell(&json!({"kind":"cursor"})));
    let mut b=json!({"id":"t","expectedStartedAt":7,"expectedSessionId":"s","text":"echo ok","submit":true});
    let body=stream_body(&b).unwrap();
    assert_eq!(body["data"],"echo ok\r");
    assert_eq!(body["expectedStartedAt"],7);
    assert_eq!(body["expectedSessionId"],"s");
    assert_eq!(text(&body["inputId"]).len(),32);
    b["submit"]=false.into();
    assert_eq!(stream_body(&b).unwrap()["data"],"echo ok");
    b["keys"]=json!(["up","enter"]);
    assert_eq!(stream_body(&b).unwrap()["data"],"\x1b[A\r");
    b["keys"]=json!(["unknown"]);
    assert!(stream_body(&b).is_err());
}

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
    let r=if shell(t){
        c.post("/api/term/stream",stream_body(&b)?).await?
    }else{
        let mut r=c.post("/api/term/send",b.clone()).await?;
        if b["deliveryId"].is_string(){r["deliveryId"]=b["deliveryId"].clone()}
        r
    };
    let status=if r["queued"]==true{"전송 대기"}else{"터미널 입력 접수"};
    output(a,&r,&format!("{status} · {}",label(t)));
    Ok(())
}

