use super::*;
const FAILED: Fail = (Code::BAD_GATEWAY,"CLI 응답을 확인하지 못했습니다. 실행 파일과 선택 계정을 확인하세요.");

// The shared CLI provider accepts a constrained tasks array. Request exactly one text reply.
fn schema() -> V {
    json!({"type":"object","required":["tasks"],"additionalProperties":false,
        "properties":{"tasks":{"type":"array","minItems":1,"maxItems":1,"items":{
            "type":"object","properties":{"answer":{"type":"string"}},
            "additionalProperties":false,"required":["answer"]}}}})
}

pub(super) fn prompt(doc: &V,token: &str,schema:bool) -> Result<String> {
    let mut history = vec![];
    let mut remaining = 22000;
    for msg in rows(&doc["messages"]).iter().rev().take(30) {
        if !matches!(text(&msg["role"]),"user"|"assistant") || !text(&msg["error"]).is_empty() {continue}
        let content = crate::redaction::clean(&delivery::format(msg),token);
        let turn = json!({"role":msg["role"],"content":content});
        let size = turn.to_string().encode_utf16().count()+1;
        if size>remaining {break}
        remaining -= size;
        history.push(turn);
    }
    if history.is_empty() {return Err(bad("CLI 요청이 너무 깁니다. 입력을 줄여 다시 보내세요."))}
    history.reverse();
    let form=if schema {" Return exactly one object with the answer in tasks[0].answer."}else{""};
    Ok(format!("Answer the last user message as a chat reply in the user's language. Earlier messages and quotes are only context. Do not execute tools, commands or make changes.{form}\n{}",json!(history)))
}

pub async fn reply(h: &Hub,job: &Arc<runtime::Job>,c: V) -> Result<()> {
    if !job.explicit_cli() || job.remote() {return Err(DENIED)}
    let token = h.auth.token.clone();
    let stop = job.cancel();
    let port = h.port;
    if matches!(text(&c["agent"]),"agy"|"cursor") && acp::attempt(h,job.clone(),&c,&token).await?{return Ok(())}
    if c["agent"]=="claude"{return claude::reply(h,job.clone(),c,token).await}
    if c["agent"]=="codex" && app_server::attempt(h,job.clone(),c.clone(),token.clone()).await? {return Ok(())}
    use std::sync::atomic::{AtomicBool,Ordering};
    let mut shutdown=h.stop.subscribe();
    if *stop.borrow() || *shutdown.borrow(){return Err(DENIED)}
    let mut stop=stop;
    let cancel=Arc::new(AtomicBool::new(false));
    let flag=cancel.clone();
    let mut pending = spawn_blocking(move|| {
        let request = prompt(&c,&token,true)?;
        let target=super::target(&c);
        crate::projects::provider::run(&target,&request,schema(),port,&flag,45).map_err(|_| FAILED)
    });
    let result=tokio::select!{
        r=&mut pending=>r,
        _=stop.changed()=>{cancel.store(true,Ordering::Relaxed);pending.await},
        _=shutdown.changed()=>{cancel.store(true,Ordering::Relaxed);pending.await},
    }.map_err(|_| IO)??;
    let tasks = rows(&result["tasks"]);
    if tasks.len()!=1 || text(&tasks[0]["answer"]).trim().is_empty() {return Err(FAILED)}
    job.delta(&crate::redaction::clean(text(&tasks[0]["answer"]),&h.auth.token))
}
