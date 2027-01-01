use super::*;
pub(super) fn switching(b:&V)->bool{
    b["explicit"]==true&&matches!(b["op"].as_str(),Some("check"|"hibernate"))
}
fn viewing_blocks(b:&V,count:usize)->bool{
    count!=0&&b["op"]!="close"&&!(count==1&&switching(b))
}
#[test]
fn only_one_viewer_during_explicit_switch(){
    for op in ["check","hibernate"]{
        let b=json!({"op":op,"explicit":true});
        assert!(!viewing_blocks(&b,1));
        assert!(viewing_blocks(&b,2));
        assert!(viewing_blocks(&json!({"op":op}),1));
    }
    assert!(viewing_blocks(&json!({"op":"dormant","explicit":true}),1));
}
pub(super) fn allow(s:&State,t:&Term,op:&str,b:&V)->Result<(),&'static str>{
    let m=&*t.meta;
    let sid=&b["expected"]["sessionId"];
    if t.hibernate.is_some()||["operator","research","projectTask","projectMerge","remoteRun","dispatchPending",
        "startupHandling","restoring","directBusy","turnActive","hasInitialPrompt","appSession"].iter()
        .any(|k|!m[*k].is_null()&&m[*k]!=false){
        return Err("운영자 또는 진행 중인 작업을 보호했습니다.")
    }
    if !m["queuedChat"].is_null()&&!m["queuedChat"].as_array().is_some_and(Vec::is_empty){
        return Err("전송 대기 중인 메시지가 있습니다.")
    }
    if s.terms.values().any(|o|o.id!=t.id&&
        (o.exited.is_none()||o.meta["hibernation"].is_object())&&(
          o.meta["parentTermId"]==t.id||o.meta["windowParent"]["termId"]==t.id||
          sid.is_string()&&(o.meta["sessionId"]==*sid||o.meta["hibernation"]["sessionId"]==*sid||
            o.meta["windowParent"]["sessionId"]==*sid))){
        return Err("연결된 하위 세션이나 같은 대화가 열려 있습니다.")
    }
    if op=="forget"||op=="wake"{
        if op=="forget"&&b["explicit"]!=true&&t.changed.receiver_count()>0{
            return Err("터미널을 보고 있습니다.")
        }
        return if t.exited.is_some()&&t.process.is_none()&&
            (op=="wake"&&t.exited==Some(0)&&m["hibernation"]["sessionId"].is_string()||
             op=="forget"&&(m["hibernation"].is_null()||b["explicit"]==true)){
            Ok(())
        }else{Err("터미널 상태가 변경되었습니다.")}
    }
    if t.exited.is_some()||t.process.is_none()||t.pid==0||!m["hibernation"].is_null()||
        m["status"]=="busy"||m["needsInput"]==true||t.probe.is_some()||
        m["startupBlock"].as_str().is_some_and(|s|!s.is_empty())||
        (!m["agent"].is_null()&&t.prompt.pending()){
        return Err("작업이나 응답을 기다리는 터미널입니다.")
    }
    if t.write!=0&&(t.output_at<=t.write||now().saturating_sub(t.write)<1000){
        return Err("최근 입력이 처리될 때까지 기다려 주세요.")
    }
    if viewing_blocks(b,t.viewers.receiver_count()){return Err("터미널을 보고 있습니다.")}
    if op=="discard"&&(m["projectAutoClose"]!=true||m["projectSubmitted"]==true||
        t.write>0||sid.is_string()||m["status"]!="idle"){return Err("미사용 터미널이 아닙니다.")}
    if matches!(op,"hibernate"|"check")&&(!sid.is_string()||m["sessionId"]!=*sid||
        !matches!(t.agent(),"codex"|"claude"|"agy")){return Err("절전할 대화가 없습니다.")}
    Ok(())
}
