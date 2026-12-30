use super::*;
use crate::history::{files,gemini,transcript};
mod snapshot;
mod markdown;
const MISSING:Fail=(Code::NOT_FOUND,"참조할 대화 기록이 없습니다.");
const LIMIT:usize=3_000_000;
const LARGE:Fail=(Code::PAYLOAD_TOO_LARGE,"참조할 대화 기록이 너무 큽니다.");

fn visible(id:&str)->Result<policy::Policy>{
    if !archive::valid(id)&&!id.strip_prefix("chat-").is_some_and(files::valid){return Err(MISSING)}
    let p=policy::read().ok_or(IO)?;
    if p.hidden.contains(id){return Err(MISSING)}
    Ok(p)
}
async fn target(h:&Hub,b:&V)->Result<String>{
    let sid=text(&b["sessionId"]);
    if b["termId"].is_null(){return Ok(sid.into())}
    let tid=b["termId"].as_u64().map(|n|n.to_string()).unwrap_or_else(||text(&b["termId"]).into());
    let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|IO)?;
    let t=terms.iter().find(|t|t["id"]==tid).ok_or(MISSING)?;
    let id=text(&t["sessionId"]);
    if !sid.is_empty()&&sid!=id||b.get("expectedStartedAt").is_some_and(|s|*s!=t["startedAt"]){return Err(CONFLICT)}
    Ok(id.into())
}
pub(super) async fn run(h:Hub,q:Params,b:Option<V>,remote:bool)->Result<V>{
    static WORK:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    let permit=WORK.try_acquire().map_err(|_|(Code::TOO_MANY_REQUESTS,"대화 참조를 준비하고 있습니다."))?;
    let id=if let Some(body)=&b{target(&h,body).await?}else{q.get("id").cloned().unwrap_or_default()};
    let named=b.is_none()&&q.contains_key("name");
    let args=Params::from([("id".into(),id.clone()),("limit".into(),"2000".into())]);
    let chat=if !named&&id.starts_with("chat-"){
        let (status,Json(v))=crate::structured::run(h,args.clone(),None,remote).await;
        if status!=Code::OK{return Err(MISSING)}
        Some(v)
    }else{None};
    tokio::task::spawn_blocking(move||{
        let _permit=permit;
        if named{return snapshot::read(&q,remote)}
        let p=visible(&id)?;
        if b.is_none()&&chat.is_none(){return snapshot::title(&id,&p)}
        let v=if let Some(c)=chat{c}else if gemini::valid(&id){gemini::read(&args,remote,false).ok_or(MISSING)?}
            else{transcript::read(&args,remote).filter(|v|v["hidden"]!=true).ok_or(MISSING)?};
        let title=policy::custom(&p.branches["titles"][&id]).unwrap_or(text(&v["title"]));
        let mut out=json!({"ok":true,"sessionId":id,"title":title});
        if b.is_some(){out["path"]=json!(snapshot::write(&id,markdown::render(&id,title,&v,remote)?)?)}
        Ok(out)
    }).await.map_err(|_|IO)?
}
