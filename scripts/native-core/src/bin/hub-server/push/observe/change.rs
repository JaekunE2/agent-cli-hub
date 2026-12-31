use super::*;
#[derive(Default)]
pub(super) struct Row{
    sid:String,input:u64,end:u64,waiting:bool,busy:bool,sent:u64,pub(super) pending:bool,
}
pub(super) fn update(t:&V,old:Option<Row>,last:u64,now:u64)->(Row,Option<&'static str>){
    let at=|k:&str|t[k].as_u64().unwrap_or(0);
    let (input,start,stop)=(at("lastInputAt"),at("startedAt"),at("turnStoppedAt"));
    let end=at("turnEndedAt").max(stop);
    let sid=text(&t["sessionId"]);
    let old=old.filter(|r|sid.is_empty()||r.sid.is_empty()||sid==r.sid);
    let first=old.is_none()&&(last==0||start<last);
    let mut r=old.unwrap_or_default();
    if !sid.is_empty(){r.sid=sid.into()}
    if r.input!=input{
        r.input=input;
        r.busy=false;r.pending=false;r.waiting=false;r.sent=0;
    }
    let fresh=!first&&end>r.end&&end>=input.max(start);
    r.end=r.end.max(end);
    let prompt=t["needsInput"]==true||t["responseKind"].is_string()||
        matches!(text(&t["startupBlock"]),"permission"|"confirmation"|"login"|"folder-trust");
    if prompt||!text(&t["startupBlock"]).is_empty(){
        let need=prompt&&t["startupHandling"]!=true;
        let waiting=need&&!r.waiting&&!first;
        r.waiting=need;r.busy=false;r.pending=false;
        return (r,waiting.then_some("waiting"))
    }
    r.waiting=false;
    let exited=!t["exited"].is_null();
    if at("queuedChatCount")>0{r.busy=false;r.pending=false;return (r,None)}
    if !exited&&(t["status"]=="busy"||t["turnActive"]==true||t["observedTurn"]=="busy"){
        let resize=at("lastResizeAt");
        let startup=t["hasInitialPrompt"]!=true&&input<=start&&now.saturating_sub(start)<15000;
        if !startup&&(resize<=input||now.saturating_sub(resize)>=6000){r.busy=true}
        r.pending=false;
        return (r,None)
    }
    if first||!(r.busy||r.pending||fresh){return (r,None)}
    r.busy=false;
    if r.sent>0&&!r.pending&&(!fresh||end<=r.sent){return (r,None)}
    if !exited&&!r.pending{
        r.pending=t["status"]=="idle"||fresh;
        return (r,None)
    }
    r.pending=false;
    r.sent=now;
    let status=if t["observedTurn"]=="failed"{"failed"}
        else if t["observedTurn"]=="stopped"{"stopped"}
        else if stop>0&&stop>=input||t["turnAborted"]==true&&t["observedTurn"]!="done"&&end>=input{"stopped"}
        else if t["exited"]==0{"exited"}else if exited{"failed"}else{"done"};
    let completed_at=if end>0{end}else{at("lastOutputAt")};
    let seen=at("seenAt")>=completed_at&&at("seenAt")>start;
    (r,(!(status=="done"&&seen)).then_some(status))
}
