use super::*;
mod watch;
pub(super) use watch::start as watch;

fn eligible(t:&Term)->bool{
    let m=&t.meta;
    let stamp=&m["smartSubmission"];
    t.agent()=="agy"&&stamp["at"]==t.write&&stamp["seq"]==t.prompt.input_seq&&
        stamp["attempts"].as_u64().unwrap_or(0)<3&&queue::items(t).is_empty()&&
        !["operator","appId","projectTask","projectMerge","research","remoteRun","startupBlock",
            "startupHandling","hibernation","restoring","needsInput","responseKind","background","turnAborted"]
            .iter().any(|k|!m[*k].is_null()&&m[*k]!=false&&m[*k]!="")&&
        m["turnStoppedAt"].as_u64().unwrap_or(0)<t.write&&
        m["lastInputAt"].as_u64().unwrap_or(0)<=t.write
}
pub(super) fn resume(t:&mut Term,b:&V,screen:&ready::Screen)->Reply{
    let sub=&t.meta["smartSubmission"];
    let attempts=sub["attempts"].as_u64().unwrap_or(0);
    let Some(report)=b["reportAt"].as_u64()else{return stale()};
    let live=t.display();
    if live["responseKind"].as_str().is_some_and(|s|!s.is_empty())||live["needsInput"]==true||
        live["turnStoppedAt"].as_u64().is_some_and(|at|at>=t.write)||
        !eligible(t)||!screen.empty_agy()||!screen.idle(t)||!b["expectedSessionId"].is_string()||
        b["seq"]!=t.prompt.input_seq||b["generation"]!=t.generation||b["end"]!=t.buf.end||
        b["requestId"]!=sub["id"]||b["at"]!=t.write||report<t.write||
        now().saturating_sub(t.output_at.max(report))<4000||t.output_at<=t.write||
        attempts>0&&now().saturating_sub(t.write)<10000{return stale()}
    let Some(id)=sub["id"].as_str()else{return stale()};
    let prompt=json!({"text":"진행 보고 직후 턴이 조기 종료되었습니다. 남은 작업을 이어서 진행하고 최종 답변을 완료해 주세요.",
        "submit":true,"_suffix":format!(" [Hub SMART {id}]")});
    if !input::submit(t,&prompt,screen){return stale()}
    Arc::make_mut(&mut t.meta)["smartSubmission"]["attempts"]=json!(attempts+1);
    (200,json!({"ok":true}))
}
// Only server-generated suffixes attached to an actual PTY write are evidence.
pub(super) fn remember(t:&mut Term,b:&V){
    if b["submit"]!=true||b["nativeSlash"]==true||b["interactiveReply"]==true{return}
    let Some(s)=b["_suffix"].as_str()else{return};
    let Some(id)=s.rsplit_once(" [Hub SMART ").and_then(|(_,v)|v.split_once(']')).map(|(id,_)|id)
        .filter(|id|id.len()==24&&id.bytes().all(|c|c.is_ascii_hexdigit()))else{return};
    let at=t.write;
    let meta=Arc::make_mut(&mut t.meta);
    meta["smartSubmission"]=json!({"id":id,"at":at});
    if meta["agent"]=="agy"&&!b["replyId"].is_string()&&!b["expectedApprovalId"].is_string(){
        meta["smartSubmission"]["seq"]=json!(t.prompt.input_seq)
    }
}
