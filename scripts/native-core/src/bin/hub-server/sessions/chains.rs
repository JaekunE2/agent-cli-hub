use super::*;
use axum::{Router,routing::get,extract::DefaultBodyLimit};
use tokio::task::spawn_blocking;
mod storage;
mod record;
mod scope;
mod worker;
mod dispatch;
mod source;
pub(crate) use worker::start;

fn answer(result:Result<V>)->Reply{
    match result{
        Ok(v)=>(Code::OK,Json(v)),
        Err((code,message))=>(code,Json(json!({"ok":false,"error":message})))
    }
}
pub(crate) fn routes()->Router<Hub>{
    Router::new().route("/api/chains",get(index).post(create).delete(cancel)
        .layer(DefaultBodyLimit::max(65536)))
}
async fn index(h:HeaderMap)->Reply{
    if !local(&h){return answer(Err(DENIED))}
    answer(spawn_blocking(||{
        let rows=storage::list_rows()?;
        Ok(json!({"ok":true,"chains":rows.iter().map(storage::public).collect::<Vec<_>>() }))
    }).await.unwrap_or(Err(IO)))
}
async fn create(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !local(&headers){return answer(Err(DENIED))}
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{return answer(Err(IO))};
    let result=spawn_blocking(move||record::create(&b,&terms,&h.auth.token)).await.unwrap_or(Err(IO));
    if result.is_ok(){worker::WAKE.notify_one()}
    answer(result)
}
async fn cancel(h:HeaderMap,Query(q):Query<Params>)->Reply{
    if !local(&h){return answer(Err(DENIED))}
    let result=spawn_blocking(move||{
        let id=q.get("id").filter(|id|!id.is_empty()).ok_or(INVALID)?;
        let mode=q.get("mode").map_or("cancel",String::as_str);
        if !matches!(mode,"cancel"|"remove"){return Err(INVALID)}
        storage::cancel(id,mode=="remove")
    }).await.unwrap_or(Err(IO));
    if result.is_ok(){worker::WAKE.notify_one()}
    answer(result)
}
