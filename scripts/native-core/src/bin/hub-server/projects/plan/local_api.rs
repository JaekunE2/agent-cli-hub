use super::*;
use crate::local_llm::{network,registry};

fn failed()->Reply{fail(StatusCode::BAD_GATEWAY,"등록한 모델 서버의 응답과 계획 형식을 확인하세요.")}
pub(in crate::projects) async fn plan(t:&V,prompt:String,schema:V,stop:&AtomicBool)->Result<V>{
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
    if !rows(&server["models"]).contains(&t["model"]){return Err(bad())}
    let expected=t["candidateEndpoint"].as_str();
    let url=network::base(text(&server["url"]),expected.is_some()).map_err(|_|bad())?;
    if expected.is_some_and(|v|crate::schedule::storage::digest(url.as_bytes())!=v){return Err(stale())}
    let path=if server["protocol"]=="openai"{""}else{"/v1"};
    let message=format!("{prompt}\nReturn JSON only, no markdown. Schema\n{schema}");
    let mut body=json!({"model":t["model"],"stream":false,
        "messages":[{"role":"user","content":message}]});
    if let Some(e)=network::reasoning(&server,text(&t["model"]),text(&t["effort"])){
        body["reasoning_effort"]=json!(e)
    }
    let mut response=network::client(120).map_err(|_|failed())?
        .post(format!("{url}{path}/chat/completions")).json(&body).send().await
        .and_then(|r|r.error_for_status()).map_err(|_|failed())?;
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
