use super::*;
use crate::local_llm::{network,registry,settings};

fn model_error(code:&str)->Reply{
    let error=if code=="MODEL_RATE_LIMIT"{"등록 모델의 요청 한도에 도달했습니다."}
        else{"등록한 서버에서 모델을 찾을 수 없습니다."};
    (StatusCode::BAD_GATEWAY,Json(json!({"error":error,"code":code})))
}

fn failed()->Reply{fail(StatusCode::BAD_GATEWAY,"등록한 모델 서버의 응답과 계획 형식을 확인하세요.")}
pub(crate) async fn plan(t:&V,prompt:String,schema:V,stop:&AtomicBool)->Result<V>{
    let req=send(t,prompt,schema);
    tokio::pin!(req);
    loop{
        if stop.load(Ordering::Relaxed){return Err(cancelled())}
        if let Ok(result)=tokio::time::timeout(std::time::Duration::from_millis(120),&mut req).await{
            return result
        }
    }
}
async fn send(t:&V,prompt:String,schema:V)->Result<V>{
    let server=registry::get(text(&t["serverId"])).await.map_err(|_|bad())?;
    let expected=t["candidateEndpoint"].as_str();
    let url=network::base(text(&server["url"]),expected.is_some()).map_err(|_|bad())?;
    if expected.is_some_and(|v|crate::schedule::storage::digest(url.as_bytes())!=v){return Err(stale())}
    if !rows(&server["models"]).contains(&t["model"]){return Err(model_error("MODEL_UNAVAILABLE"))}
    let path=if server["protocol"]=="openai"{""}else{"/v1"};
    let message=format!("{prompt}\nReturn JSON only, no markdown. Schema\n{schema}");
    let mut body=json!({"model":t["model"],"stream":false,
        "messages":[{"role":"user","content":message}]});
    if let Some(e)=network::reasoning(&server,text(&t["model"]),text(&t["effort"])){
        body["reasoning_effort"]=json!(e)
    }
    if server["protocol"]!="openai"{
        if let Some(n)=settings::context(&server,text(&t["model"])).await{
            body["options"]=json!({"num_ctx":n});
        }
    }
    let mut response=network::client(120).map_err(|_|failed())?
        .post(format!("{url}{path}/chat/completions")).json(&body).send().await.map_err(|_|failed())?;
    match response.status().as_u16(){
        200..=299=>(),
        404=>return Err(model_error("MODEL_UNAVAILABLE")),
        429=>return Err(model_error("MODEL_RATE_LIMIT")),
        _=>return Err(failed())
    }
    let mut bytes=vec![];
    while let Some(chunk)=response.chunk().await.map_err(|_|failed())?{
        if bytes.len()+chunk.len()>524288{return Err(failed())}
        bytes.extend_from_slice(&chunk)
    }
    let value:V=serde_json::from_slice(&bytes).map_err(|_|failed())?;
    let s=text(&value["choices"][0]["message"]["content"]).trim();
    let content=s.strip_prefix("```json").and_then(|r|r.strip_suffix("```")).unwrap_or(s);
    serde_json::from_str(content).map_err(|_|failed())
}
