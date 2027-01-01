use super::*;
pub fn status(code:u16)->Fail{
    (Code::BAD_GATEWAY,match code{
        400=>"모델 서버가 요청 형식을 거부했습니다. (HTTP 400)",
        401=>"모델 서버 인증에 실패했습니다. (HTTP 401)",
        403=>"모델 서버가 요청 접근을 거부했습니다. (HTTP 403)",
        404=>"요청한 경로나 모델이 없습니다. (HTTP 404)",
        429=>"모델 서버의 요청 한도에 도달했습니다. (HTTP 429)",
        503=>"모델 서버가 일시적으로 요청을 처리할 수 없습니다. (HTTP 503)",
        _=>HTTP.1,
    })
}
pub fn network(e:reqwest::Error)->Fail{
    if e.is_timeout(){return (Code::GATEWAY_TIMEOUT,"모델 서버 응답 대기 시간이 초과됐습니다.")}
    if e.is_connect(){return (Code::BAD_GATEWAY,"모델 서버에 연결하지 못했습니다. 주소와 서버 상태를 확인하세요.")}
    HTTP
}
#[test]
fn context_and_effort_follow_this_model(){
    let server=json!({"protocol":"ollama"});
    let c=json!({"effort":"high"});
    let body=body_with_ctx(&c,&server,"example",Some(4096));
    assert_eq!(body["options"]["num_ctx"],4096);
    assert_eq!(body["reasoning_effort"],"high");
    let api=body_with_ctx(&c,&json!({"protocol":"openai"}),"example",Some(8192));
    assert_eq!(api["reasoning_effort"],"high");
    assert!(api["options"].is_null());
    assert!(body_with_ctx(&V::Null,&server,"example",None)["options"].is_null());
}
#[allow(dead_code)]
pub fn body(c:&V,server:&V,model:&str)->V{
    body_with_ctx(c, server, model, None)
}
pub fn body_with_ctx(c:&V,server:&V,model:&str,max_ctx_tokens:Option<u64>)->V{
    let mut body=json!({"model":model,"stream":true});
    let effort=network::reasoning(server,model,text(&c["effort"]));
    if server["protocol"]=="openai"&&network::qwen4(&model.to_ascii_lowercase()){
        let think=effort.as_deref().is_some_and(|e|e!="none");
        body["temperature"]=json!(if think{1.0}else{0.7});
        body["top_p"]=json!(if think{0.95}else{0.8});
        body["top_k"]=json!(20);
        if !think{body["presence_penalty"]=json!(1.5)}
    }
    if server["protocol"]!="openai"{
        if let Some(ctx)=max_ctx_tokens.filter(|&n|n>0){
            body["options"]=json!({"num_ctx":ctx});
        }
    }
    if let Some(value)=effort{body["reasoning_effort"]=json!(value)}
    body
}
pub async fn rounds(scope:&tools::Scope)->Result<usize>{
    if scope.restricted(){return Ok(8)}
    let limited=spawn_blocking(settings::limit_rounds).await.map_err(|_|IO)??;
    Ok(if limited{24}else{256})
}
pub fn finish(body:&mut V,messages:&mut Vec<V>)->Result<()>{
    body.as_object_mut().ok_or(FORMAT)?.remove("tools");
    messages.push(json!({"role":"user","content":"The tool budget is exhausted. Summarize verified findings and any unfinished work without further calls."}));
    Ok(())
}
