use axum::{body::{Body,Bytes},extract::Query,http::{HeaderMap,StatusCode as Code},Json};
use futures_util::StreamExt;
use serde_json::{json,Value as V};
use tokio::sync::mpsc;
use std::{collections::HashMap,time::Duration};
mod save;
pub mod wiki;
type Params=HashMap<String,String>;
type Reply=(Code,Json<V>);
static UPLOADS:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(4);

pub(crate) async fn local(headers:HeaderMap,Query(q):Query<Params>,body:Body)->Reply{
    if !crate::sessions::local(&headers){
        return (Code::FORBIDDEN,Json(json!({"error":"허브 연결을 확인하세요."})))
    }
    upload(q,body).await
}
pub(crate) async fn remote(uri:&axum::http::Uri,m:&V)->Result<Reply,u16>{
    use base64::{Engine,engine::general_purpose::STANDARD};
    let Query(q)=Query::try_from_uri(uri).map_err(|_|400u16)?;
    let b=m["body"].as_str().ok_or(400u16)?;
    if b.len()>32*1024*1024{return Err(413)}
    let bytes=STANDARD.decode(b).map_err(|_|400u16)?;
    Ok(upload(q,Body::from(bytes)).await)
}
async fn upload(mut q:Params,body:Body)->Reply{
    let Ok(permit)=UPLOADS.try_acquire() else{
        return (Code::TOO_MANY_REQUESTS,Json(json!({"error":"다른 파일을 올리고 있습니다. 잠시 후 다시 시도하세요."})))
    };
    let name=q.remove("name").unwrap_or_default();
    let (tx,rx)=mpsc::channel::<Option<Bytes>>(4);
    let job=tokio::task::spawn_blocking(move||{
        let _permit=permit;
        save::stream(name,rx)
    });
    let mut data=body.into_data_stream();
    loop{
        match tokio::time::timeout(Duration::from_secs(90),data.next()).await{
            Ok(Some(Ok(chunk)))=>if tx.send(Some(chunk)).await.is_err(){break},
            Ok(None)=>{let _=tx.send(None).await;break},
            _=>break
        }
    }
    drop(tx);
    match job.await{
        Ok(Ok(path))=>(Code::OK,Json(json!({"path":path}))),
        _=>(Code::SERVICE_UNAVAILABLE,Json(json!({"error":"파일 전송이 끊겼거나 저장할 수 없습니다. 다시 시도하세요."})))
    }
}
