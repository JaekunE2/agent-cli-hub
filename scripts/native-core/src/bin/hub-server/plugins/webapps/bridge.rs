use super::*;
use axum::body::Body;

pub(super) async fn models(State(h):State<Hub>,headers:HeaderMap,Path((id,op)):Path<(String,String)>)->Response{
    respond(call(&h,headers,id,op,None).await)
}
pub(super) async fn send(State(h):State<Hub>,headers:HeaderMap,Path((id,op)):Path<(String,String)>,Json(b):Json<V>)->Response{
    respond(call(&h,headers,id,op,Some(b)).await)
}
fn respond(v:Result<Response>)->Response{v.unwrap_or_else(|e|reply(Err(e)).into_response())}
async fn call(h:&Hub,headers:HeaderMap,id:String,op:String,data:Option<V>)->Result<Response>{
    if !crate::sessions::local(&headers){return Err(DENIED)}
    let a=apps().iter().find(|a|a["id"]==id).ok_or(UNKNOWN)?;
    if !a["page"].is_string()||!matches!(text(&a["bridge"]),"llm-web-bridge.js"|"public/llm-web-bridge.js"){
        return Err(DENIED)
    }
    let mut u=entry::local(a).ok_or(DENIED)?;
    if u.port()==Some(h.port){return Err(DENIED)}
    u.set_path(&format!("/api/{op}"));
    let http=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(300)).build().map_err(|_|IO)?;
    let req=match (op.as_str(),data){
        ("tags",None)=>http.get(u),
        ("chat"|"generate",Some(b)) if b.is_object()&&b["model"].is_string()&&b["tools"].is_null()
            &&b["template"].is_null()=>http.post(u).json(&b),
        _=>return Err(BAD)
    };
    let r=req.send().await.map_err(|_|IO)?;
    if !r.status().is_success(){return Err(IO)}
    let stream=futures_util::stream::try_unfold(r,|mut r|async move{
        Ok::<_,reqwest::Error>(r.chunk().await?.map(|part|(part,r)))
    });
    let mime=if op=="tags"{"application/json"}else{"application/x-ndjson"};
    Ok(([("content-type",mime),("cache-control","no-store"),("x-content-type-options","nosniff")],Body::from_stream(stream)).into_response())
}
