use super::*;
pub(super) fn send(b:&V)->Result<(),Reply>{
    let invalid=||fail("INVALID_INPUT","전송할 내용과 터미널 정보를 확인하세요.");
    if let Some(id)=b.get("expectedApprovalId"){
        if id.as_str().is_some_and(|v|v.len()==32&&v.bytes().all(|c|c.is_ascii_hexdigit()))&&
            b["keys"].as_array().is_some_and(|a|a.len()==1&&matches!(a[0].as_str(),Some("enter"|"esc")))&&
            b.as_object().is_some_and(|o|o.keys().all(|k|matches!(k.as_str(),"id"|"keys"|"expectedApprovalId"|
                "expectedStartedAt"|"expectedSessionId"))){return Ok(())}
        return Err(fail("APPROVAL_CHANGED","터미널에서 현재 승인 요청을 확인하세요."))
    }
    if !b["cooperate"].is_null()&&b["cooperate"]!=false&&b["cooperate"]!=""{
        if !matches!(b["cooperate"].as_str(),Some("auto"|"parallel"|"codex"|"claude"|"agy"))||
            !b["expectedStartedAt"].is_u64()||b["submit"]!=true||b["immediate"]==true||
            b["nativeSlash"]==true||b["interactiveReply"]==true||!b["text"].as_str().is_some_and(
                |s|!s.trim_start().starts_with(['/', '@'])){return Err(invalid())}
    }
    for (k,v) in b.as_object().ok_or_else(invalid)?{
        if !match k.as_str(){
            "id"|"expectedStartedAt"=>v.is_string()||v.is_u64(),
            "text"|"deliveryId"=>v.is_string(),
            "expectedSessionId"=>v.as_str().is_some_and(|s|!s.trim().is_empty()&&s.len()<=256),
            "keys"=>v.as_array().is_some_and(|a|a.len()<=32&&a.iter().all(V::is_string)),
            "cooperate"=>true,
            "submit"|"afterTurn"|"immediate"|"clearDraft"|"interactiveReply"|"resendIfMissing"|
            "nativeSlash"|"waitForReady"|"queueIfBusy"|"defer"|"trustStartupHooks"=>v.is_boolean(),
            _=>false
        }{return Err(invalid())}
    }
    let text=b["text"].as_str().unwrap_or("");
    let keys=b["keys"].as_array().is_some_and(|v|!v.is_empty());
    if text.encode_utf16().count()>380000||text.chars().any(|c|c.is_control()&&!matches!(c,'\n'|'\r'|'\t'))||
        (!keys&&text.trim().is_empty())||(keys&&!text.is_empty())||
        b["nativeSlash"]==true&&(!text.starts_with('/')||text.contains(['\r','\n']))||
        b["submit"]!=true&&text.contains(['\r','\n'])||
        b["afterTurn"]==true&&(b["immediate"]==true||b["queueIfBusy"]!=true||b["submit"]!=true||keys){
        return Err(invalid())
    }
    Ok(())
}
