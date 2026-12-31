use super::*;
mod keys;
#[cfg(test)]mod tests;
pub(super) fn write(t:&mut Term,data:&str)->bool{
    if !t.write(data){return false}
    t.write=now().max(t.meta["turnEndedAt"].as_u64().unwrap_or(0).min(now()+1));
    t.revision+=1;
    true
}
pub(super) fn submit(t:&mut Term,b:&V,screen:&ready::Screen)->bool{
    if !write(t,&text(b,screen,t.agent())){return false}
    crate::overview::turn::submitted(t,b);
    super::smart::remember(t,b);
    echo::remember(t,screen);
    if let Some(wire)=b["_prompt"].as_str(){
        crate::launch::bind::capture(t,&json!({"text":wire,"submit":true,"_suffix":b["_suffix"]}));
    }else{crate::launch::bind::capture(t,b);}
    true
}
fn text(b:&V,screen:&ready::Screen,agent:&str)->String{
    let mut s=String::new();
    if screen.search{s.push('\x1b')}
    if b["clearDraft"]==true&&!screen.busy{s.push('\x15')}
    let raw=prompt::body(b).replace("\r\n","\n").replace('\r',"\n");
    let slash=b["nativeSlash"]==true||raw.starts_with('/')&&!raw.contains('\n');
    let suffix=if slash||b["submit"]!=true{""}else{b["_suffix"].as_str().unwrap_or_default()};
    let paste=!slash&&b["submit"]==true&&(agent=="codex"||raw.contains(['\n','\t'])||
        !suffix.is_empty()||agent!="cursor"&&raw.encode_utf16().take(81).count()>80);
    if paste{s.push_str("\x1b[200~")}
    s.push_str(&raw);
    s.push_str(suffix);
    if paste{s.push_str("\x1b[201~")}
    if b["submit"]==true{
        s.push(if b["immediate"]==true&&screen.busy&&screen.steer{'\t'}else{'\r'});
    }
    s
}
pub(super) fn send(host:&Host,t:&mut Term,b:&V,screen:&ready::Screen)->Reply{
    if let Some(v)=b["keys"].as_array().filter(|v|!v.is_empty()){
        let Some(raw)=keys::encode(v)else{return fail("INVALID_INPUT","지원하지 않는 터미널 키입니다.")};
        if !write(t,&raw){return fail("INPUT_FAILED","터미널 키 입력을 전달하지 못했습니다.")}
        return (200,json!({"ok":true}))
    }
    let speed=t.agent()=="codex"&&b["submit"]==true&&speed_command(b);
    if speed&&(screen.busy||screen.blocked||!queue::items(t).is_empty()){
        return fail("INPUT_BLOCKED","진행 중인 작업과 대기 요청이 끝난 뒤 속도를 변경하세요.")
    }
    if !speed{if let Some(reply)=echo::retry(host,t,b,screen){return reply}}
    let direct=b["immediate"]==true;
    let queued=!speed&&b["queueIfBusy"]==true&&!direct&&b["submit"]==true&&b["nativeSlash"]!=true&&b["interactiveReply"]!=true;
    let wait=screen.blocked||b["waitForReady"]==true&&!screen.idle(t)&&!direct;
    if queued&&(wait||b["afterTurn"]==true||b["defer"]==true||!queue::items(t).is_empty()||!screen.idle(t)){
        return queue::push(host,t,b)
    }
    if screen.draft&&b["submit"]==true&&b["interactiveReply"]!=true{return draft()}
    if wait{return fail("INPUT_BLOCKED","터미널 입력창과 확인 요청을 확인하세요.")}
    if !submit(t,b,screen){return fail("INPUT_FAILED","터미널 입력 대기열에 여유가 없습니다.")}
    if direct&&t.agent()=="agy"&&screen.frame.as_ref().is_some_and(|f|f.empty_queue()){
        echo::after(host,t,b,false)
    }
    if speed{remember_speed(Arc::make_mut(&mut t.meta),b)}
    (200,json!({"ok":true,"immediate":direct}))
}
// A bare toggle depends on the current CLI state. Drop the stale launch override.
fn remember_speed(meta:&mut V,b:&V){
    match b["text"].as_str().unwrap_or("").split_ascii_whitespace().nth(1){
        Some("off")=>meta["serviceTier"]="default".into(),
        Some("on")=>meta["serviceTier"]="fast".into(),
        None=>{if let Some(m)=meta.as_object_mut(){m.remove("serviceTier");}}
        _=>{}
    }
}
fn speed_command(b:&V)->bool{
    let Some(raw)=b["text"].as_str()else{return false};
    let mut words=raw.split_ascii_whitespace();
    matches!(words.next(),Some("/fast"|"/ultrafast"))&&
        matches!(words.next(),None|Some("on"|"off"|"status"))&&words.next().is_none()
}
pub(super) fn draft()->Reply{
    fail("INPUT_DRAFT","터미널에 작성 중인 내용이 있습니다. 전송하거나 지운 뒤 다시 시도하세요.")
}
