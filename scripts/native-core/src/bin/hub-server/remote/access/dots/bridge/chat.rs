use super::*;
use tokio::runtime::Handle;
pub(super) fn valid(s:&str)->bool{
    s.strip_prefix("chat-").or_else(||s.strip_prefix("gemini-")).is_some_and(crate::history::files::valid)
}
async fn request(h:&Hub,gemini:bool,id:&str,b:Option<V>)->Result<V>{
    use crate::history::gemini::api;
    let mut q=HashMap::new();
    if !id.is_empty(){q.insert("id".into(),id.into());}
    let (code,Json(v))=if !gemini{crate::structured::run(h.clone(),q,b,false).await}
    else if let Some(body)=b{
        let req=axum::http::Request::builder().method(Method::POST).header("content-type","application/json")
            .body(axum::body::Body::from(body.to_string())).map_err(|_|INVALID)?;
        api::post(State(h.clone()),req).await
    }else{
        let result=api::get(HeaderMap::new(),Query(q)).await;
        if !result.status().is_success(){return Err(INVALID)}
        let data=axum::body::to_bytes(result.into_body(),2<<20).await.map_err(|_|IO)?;
        return serde_json::from_slice(&data).map_err(|_|IO)
    };
    if !code.is_success(){return Err((code,"대화 처리 상태와 권한을 확인하세요."))}
    Ok(v)
}
pub(super) fn call(h:&Hub,id:&str,op:&str,b:&V)->Result<V>{
    let gemini=id.starts_with("gemini-");
    let rt=Handle::current();
    let mut data=rt.block_on(request(h,gemini,id,None))?;
    if data["cli"]==true{return Err(NO)}
    if op!="read"{
        let s=b["context"].as_str().or(b["text"].as_str()).unwrap_or(text(&b["prompt"]));
        if s.trim().is_empty()||s.len()>24000||state::mode()? !="on"{return Err(NO)}
        let payload=json!({"id":id,"action":"dot-send","text":s,"settingsRevision":data["settingsRevision"],
            "revision":data["revision"].as_u64().unwrap_or(rows(&data["messages"]).len()as u64)});
        data=rt.block_on(request(h,gemini,id,Some(payload)))?;
    }
    crate::library::remote::redact(&mut data,&h.auth.token);
    crate::relay::redact(&mut data);
    Ok(data)
}
pub(super) fn list(h:&Hub)->V{
    [false,true].into_iter().filter_map(|g|Handle::current().block_on(request(h,g,"",None)).ok())
        .flat_map(|v|rows(&v["chats"]).to_vec()).filter(|c|c["cli"]!=true)
        .map(|c|json!({"id":c["id"],"title":c["title"],"agent":c["agent"]})).collect()
}
