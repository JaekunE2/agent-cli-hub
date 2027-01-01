use super::*;
use axum::{extract::{State,Path as Key,Query},body::Bytes};
use error::answer;
fn body(h:&HeaderMap,b:Bytes,max:usize)->Result<V>{
    if b.len()>max{return Err("INPUT_TOO_LARGE")}
    if h.get("content-type").and_then(|v|v.to_str().ok()).and_then(|v|v.split(';').next())
        .is_none_or(|v|!v.trim().eq_ignore_ascii_case("application/json")){return Err("INVALID_JSON")}
    serde_json::from_slice(&b).map_err(|_|"INVALID_JSON")
}
pub async fn index(m:Method,h:HeaderMap,b:Bytes)->Reply{edit(m,h,None,b).await}
pub async fn change(m:Method,h:HeaderMap,Key(id):Key<String>,b:Bytes)->Reply{edit(m,h,Some(id),b).await}
async fn edit(m:Method,h:HeaderMap,id:Option<String>,b:Bytes)->Reply{
    if !crate::sessions::local(&h){return deny(&h)}
    let input=if m==Method::GET{Ok(V::Null)}else{body(&h,b,65536)};
    let status=if m==Method::POST{Code::CREATED}else{Code::OK};
    let res=work(move||trust::action(m,id,input?)).await;
    answer(&h,res,status)
}
pub async fn folders(State(h):State<Hub>,Key(key):Key<String>,m:Method,headers:HeaderMap,b:Bytes)->Reply{
    if !crate::sessions::local(&headers){
        return if m==Method::GET{summary(h,&key).await}else{deny(&headers)}
    }
    let input=if m==Method::GET{None}else{
        match body(&headers,b,65536){Ok(v)=>Some(v),Err(e)=>return answer(&headers,Err(e),Code::OK)}
    };
    answer(&headers,read(h,key,input).await,Code::OK)
}
pub async fn group_folders(State(h):State<Hub>,Key(id):Key<String>,m:Method,headers:HeaderMap,
    Query(q):Query<std::collections::HashMap<String,String>>,b:Bytes)->Reply{
    if !crate::sessions::local(&headers){return deny(&headers)}
    let write=m==Method::PUT;
    let input=if write{
        match body(&headers,b,65536){Ok(v)=>Some(v),Err(e)=>return answer(&headers,Err(e),Code::OK)}
    }else{None};
    let default_only=!write&&q.get("default").is_some_and(|s|s=="1");
    let terms=if default_only{vec![]}else{
        let Ok(rows)=h.host.folders(&h.auth.token).await else{return answer(&headers,Err(IO),Code::OK)};
        rows
    };
    let result=work(move||group::run(&id,&terms,default_only,input)).await;
    if write&&result.is_ok(){
        for event in ["overview","recent"]{crate::events::publish(&h.bus,event,&json!({}))}
    }
    answer(&headers,result,Code::OK)
}
pub async fn rules(m:Method,h:HeaderMap,Query(q):Query<std::collections::HashMap<String,String>>,b:Bytes)->Reply{
    if !crate::sessions::local(&h){return deny(&h)}
    let input=if m==Method::GET{Ok(None)}else{body(&h,b,3*1024*1024+4096).map(Some)};
    let result=work(move||{
        if let Some(v)=input?{rules::run(text(&v["cwd"]),Some(&v))}
        else{rules::run(q.get("cwd").ok_or(BAD)?,None)}
    }).await;
    answer(&h,result,Code::OK)
}
fn deny(h:&HeaderMap)->Reply{answer(h,Err("LOCAL_REQUIRED"),Code::FORBIDDEN)}
pub async fn work(f:impl FnOnce()->Result<V>+Send+'static)->Result<V>{
    tokio::task::spawn_blocking(f).await.unwrap_or(Err(IO))
}
