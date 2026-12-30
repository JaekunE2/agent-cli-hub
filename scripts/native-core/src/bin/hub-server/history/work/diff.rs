use super::*;
use crate::{Hub,history::{catalog,files,index,policy,Params,Query,HeaderMap,Json,Reply,StatusCode}};
pub(crate) async fn local(axum::extract::State(h):axum::extract::State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !crate::sessions::local(&headers){return (StatusCode::FORBIDDEN,Json(json!({"error":"접근 권한을 확인하세요."})))}
    run(h,q).await
}
pub(crate) async fn run(h:Hub,q:Params)->Reply{
    static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(3);
    let Ok(permit)=LIMIT.try_acquire()else{return (StatusCode::TOO_MANY_REQUESTS,Json(json!({"error":"변경 기록을 읽고 있습니다."})))};
    match tokio::task::spawn_blocking(move||{
        let _hold=permit;
        lookup(&q,&h.auth.token)
    }).await{
        Ok(Some(v))=>(StatusCode::OK,Json(v)),
        _=>(StatusCode::NOT_FOUND,Json(json!({"error":"기록된 변경 내용을 찾을 수 없습니다."})))
    }
}
fn lookup(q:&Params,token:&str)->Option<V>{
    let id=q.get("id").filter(|s|files::valid(s))?;
    let path=q.get("file").filter(|s|valid(s))?;
    let key=q.get("result")?.parse::<u64>().ok()?;
    if policy::read()?.hidden.contains(id){return None}
    let src=catalog::lookup(id)?;
    let store=index::get(&src)?;
    let mut idx=store.lock().ok()?;
    let (mut reader,..)=idx.refresh(&src)?;
    let log=idx.info.work.as_ref()?;
    let entry=log.results.values().find(|r|r.id==key)?.files.iter().find(|f|&f.path==path)?.clone();
    drop(idx);
    let mut parts=vec![];
    for span in entry.refs.iter().filter(|r|r.diff){
        let Some(data)=reader.evidence(span.at,span.len)else{continue};
        if crate::schedule::storage::digest(data)!=span.hash{continue}
        let Ok(row)=serde_json::from_slice(data)else{continue};
        if let Some(p)=patch::read(&row,src.agent,path,&span.id,span.start){parts.push(p)}
    }
    let raw=parts.join("\n\n");
    let clean=crate::redaction::clean(&raw,token);
    let mut units=0;
    let patch:String=clean.chars().take_while(|c|{units+=c.len_utf16();units<=48000}).collect();
    let partial=entry.partial||parts.len()!=entry.refs.len()||patch!=raw;
    Some(json!({"patch":patch,"partial":partial}))
}
