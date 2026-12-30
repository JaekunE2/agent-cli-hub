use super::*;
mod change;
mod view;
mod reason;
mod scheduled;
pub(super) use view::probe;
pub(super) use change::apply as change;
pub(super) use view::list as view;
pub(super) fn items(t:&Term)->&[V]{
    t.meta["queuedChat"].as_array().map_or(&[],Vec::as_slice)
}
fn list_mut(t:&mut Term)->&mut Vec<V>{
    let meta=Arc::make_mut(&mut t.meta);
    if meta["queuedChat"].is_null(){meta["queuedChat"]=json!([])}
    meta["queuedChat"].as_array_mut().unwrap()
}
fn current(t:&Term,v:&V)->bool{
    v["nativeChat"]==true&&v["startedAt"]==t.started&&v["sessionId"]==t.meta["sessionId"]&&v["agent"]==t.meta["agent"]
}
pub(super) fn push(host:&Host,t:&mut Term,b:&V)->Reply{
    let rows=items(t);
    let id=&b["_queueId"];
    if !t.meta["queuedChat"].is_null()&&!t.meta["queuedChat"].is_array()||rows.iter().any(|r|!current(t,r)){
        return changed()
    }
    if rows.len()>=50||rows.iter().map(|v|v["text"].as_str().map_or(0,str::len)).sum::<usize>()
        +b["text"].as_str().map_or(0,str::len)>1_500_000{
        return fail("QUEUE_FULL","대기 중인 메시지를 먼저 확인하세요.")
    }
    if rows.iter().any(|v|v["id"]==*id){return changed()}
    let start=rows.is_empty();
    let mut row=json!({"id":id,"nativeChat":true,"state":"queued","revision":1,"startedAt":t.started,
        "at":now(),"sessionId":t.meta["sessionId"],"agent":t.meta["agent"],"text":b["text"],
        "afterTurn":b["afterTurn"]==true,"submit":true,"_suffix":b["_suffix"]});
    if b["_projectScope"].is_string(){row["_projectScope"]=b["_projectScope"].clone()}
    if b["_projectWait"]==true{row["_projectWait"]=json!(true)}
    if b["_prompt"].is_string(){row["_prompt"]=b["_prompt"].clone()}
    if let Some(id)=reply_id(t,b){row["replyId"]=json!(id)}
    list_mut(t).push(row);
    if start{
        Arc::make_mut(&mut t.meta)["nativeChatWatch"]=id.clone();
        if scheduled::matches(t,&items(t)[0]){scheduled::timeout(host.clone(),t)}
        watch::start(host.clone(),t)
    }
    (200,json!({"ok":true,"queued":true,"queueId":id,"queueState":"queued"}))
}
pub(super) fn project_wait(t:&mut Term,waiting:bool){
    if items(t).first().is_some_and(|r|(r["_projectWait"]==true)!=waiting){
        list_mut(t)[0]["_projectWait"]=json!(waiting)
    }
}
pub(super) fn drain(t:&mut Term,screen:&ready::Screen)->Reply{
    let Some(row)=items(t).first()else{return changed()};
    if scheduled::expired(t,row)||!current(t,row)||row["state"]!="queued"||row["sending"]==true{return changed()}
    if screen.draft{
        let end=t.buf.end;
        if row["_draftAt"]!=end{list_mut(t)[0]["_draftAt"]=json!(end)}
        return changed()
    }
    if !screen.idle(t){screen.startup(t);return changed()}
    let row=row.clone();
    if !input::submit(t,&row,screen){return fail("INPUT_FAILED","터미널이 입력을 받지 못했습니다.")}
    let first=list_mut(t).remove(0);
    view::remember(t,&first,"confirmed");
    (200,json!({"ok":true}))
}
fn reply_id<'a>(t:&Term,b:&'a V)->Option<&'a str>{
    if !t.meta["projectTask"].is_object(){return None}
    let id=b["deliveryId"].as_str()?.strip_prefix("card-")?;
    (id.len()==32&&id.bytes().all(|c|c.is_ascii_hexdigit())).then_some(id)
}
pub(super) fn direct(t:&mut Term,b:&V){
    if let Some(id)=reply_id(t,b){
        let row=json!({"id":b["_queueId"],"sessionId":t.meta["sessionId"],"replyId":id});
        view::remember(t,&row,"confirmed")
    }
}
