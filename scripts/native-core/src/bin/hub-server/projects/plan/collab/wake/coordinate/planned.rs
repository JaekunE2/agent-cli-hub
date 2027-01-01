use super::*;
pub(super) fn check(c:&mut Room,active:&[V],since:u64,changed:&mut bool,wait:&mut bool)->Result<()>{
    let claims=c.b["claims"].as_object().ok_or_else(storage)?.clone();
    for (id,claim) in claims{
        let Some(at)=claim["claimedAt"].as_u64().filter(|n|*n>=since&&*n<=c.at)else{continue};
        let sid=&claim["sessionId"];
        if !sid.is_string()||claim["taskId"]!=id||c.task(&id).map_or(true,|t|t["stage"]!="planned")||
            active.iter().any(|t|t["sessionId"]==*sid){continue}
        let mut owners=rows(&c.p["tasks"]).iter().filter(|t|
            t["lastSessionId"]==*sid||t["lastRun"]["sessionId"]==*sid).peekable();
        if owners.peek().is_some()&&owners.all(|t|t["stage"]=="done"&&t["reviewStatus"]=="approved"){
            let mut body=json!({"force":true});
            board::expected(c,&id,&mut body);
            claims::set(c,&id,&body,true)?;
            *changed=true;
        }else if c.at-at>=90000{
            *changed|=flag(c,&claim["id"],&claim["taskId"],"선점한 세션 연결 대기 · 작업 재배정 여부를 확인하세요.")?;
        }else{*wait=true}
    }
    Ok(())
}
