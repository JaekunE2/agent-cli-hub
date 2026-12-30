use super::*;
mod body;
mod resources;
pub(crate) mod context;
mod live;
mod write;
pub(crate) use write::local;
type Checked<T>=std::result::Result<T,Reply>;
fn conflict()->Reply{error(StatusCode::CONFLICT,"서브 작업의 현재 상태와 폴더를 새로고침하여 확인하세요.")}
fn now()->u64{crate::usage::millis() as u64}

fn pending(turn:&V)->bool{matches!(text(&turn["state"]),"accepted"|"running"|"unconfirmed")}
fn receipt(turn:&V)->V{
    let mut v=pick(turn,"id chatId state at startedAt endedAt finishedAt requestId createdAt ts");
    if pending(turn){v["state"]=json!("unconfirmed")}
    v
}
pub(super) fn status(p:&V,t:&V,c:&V)->Option<V>{
    let list=rows(&c["messages"]);
    let last=list.last()?;
    let state=if live::running(text(&p["id"]),text(&t["id"]),c){"running"}
        else if list.iter().any(|m|pending(&m["turn"])){"unconfirmed"}
        else if last["error"]==true||!text(&last["error"]).is_empty(){"failed"}
        else if last["role"]=="assistant"{"reply"}else{return None};
    Some(json!({"taskId":t["id"],"chatId":c["id"],"state":state,"ts":last["ts"]}))
}
pub(super) fn load(list:Vec<&V>,link:&V,id:&str,q:&Params,relay:bool,token:&str)->Option<V>{
    let runs=if token.is_empty(){json!([])}else{resources::visible(&link["vaultRuns"][id],token)};
    let ack=q.get("requestId").filter(|s|s.len()==32&&s.bytes().all(|b|b.is_ascii_hexdigit()))
        .and_then(|s|link["subChatReceipts"][id].get(s));
    let active=live::read(q.get("projectId").map_or("",String::as_str),id)
        .filter(|v|list.iter().any(|c|c["id"]==v["chatId"])).unwrap_or_default();
    let ack=ack.filter(|v|!rows(&link["subChats"][id]).iter().any(|c|c["id"]==v["chatId"])||
        list.iter().any(|c|c["id"]==v["chatId"]));
    let elapsed=active["startedAt"].as_u64().map_or(0,|n|now().saturating_sub(n));
    let revision=tag(&json!([relay,id,list,ack,runs,active]));
    if q.get("since")==Some(&revision){return Some(json!({"unchanged":true,"tag":revision,"elapsedMs":elapsed}))}
    let mut budget=16*1024*1024;
    let chats=list.into_iter().map(|v|body::read(v,&mut budget,relay)).collect::<Option<Vec<_>>>()?;
    let mut data=json!({"tag":revision,"active":active,"elapsedMs":elapsed,"messageActions":!relay,"requestReceipts":!relay,"confirmTurns":!relay,"chats":chats,
        "isolatedBranches":!relay,"managedWorkspaces":!relay,"workspaceApproval":!relay,"vaultRuns":runs});
    if let Some(v)=ack{data["receipt"]=receipt(v);data["receipt"]["id"]=json!(q.get("requestId"))}
    live::apply(&mut data,&active);
    if active.is_object(){data["active"]["elapsedMs"]=json!(elapsed)}
    Some(data)
}
