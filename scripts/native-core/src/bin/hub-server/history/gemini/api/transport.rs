use super::*;
mod stream;
mod complete;

const API:&str = "https://generativelanguage.googleapis.com/v1beta/models";
const HTTP:Fail=(Code::BAD_GATEWAY,"Gemini API 요청에 실패했습니다. 연결과 모델 설정을 확인하세요.");
const FORMAT:Fail=(Code::BAD_GATEWAY,"Gemini 응답이 정상적으로 끝나지 않았습니다.");
const MAX:usize=20_000_000;

pub async fn models(key:&str)->Result<Vec<V>> {
    let client=crate::local_llm::network::client(7)?;
    let mut r=client.get(format!("{API}?pageSize=1000")).header("x-goog-api-key",key)
        .send().await.map_err(|_|HTTP)?;
    if !r.status().is_success(){return Err(HTTP)}
    let mut bytes=vec![];
    while let Some(chunk)=r.chunk().await.map_err(|_|HTTP)? {
        if bytes.len()+chunk.len()>MAX{return Err(FORMAT)}
        bytes.extend_from_slice(&chunk);
    }
    let v:V=serde_json::from_slice(&bytes).map_err(|_|FORMAT)?;
    Ok(rows(&v["models"]).iter().filter_map(|m|{
        let name=text(&m["name"]);
        let id=name.strip_prefix("models/").unwrap_or(name);
        if !account::valid_model(id) || !rows(&m["supportedGenerationMethods"]).iter().any(|v|v=="generateContent") ||
            !id.split('-').any(|k|matches!(k,"flash"|"pro")) ||
            id.split('-').any(|k|matches!(k,"image"|"tts"|"audio"|"live"|"robotics")) {return None}
        Some(json!({"id":id,"label":m["displayName"].as_str().filter(|s|!s.is_empty()).unwrap_or(id)}))
    }).collect())
}

pub async fn generate(key:String, model:&str, wire:Vec<u8>,streaming:bool,id:&str)->Result<V> {
    if wire.len()>MAX{return Err(bad("Gemini 요청 용량이 20MB를 초과합니다."))}
    if !account::valid_model(model){return Err(bad("Gemini 모델 ID를 확인하세요."))}
    let method=if streaming {"streamGenerateContent?alt=sse"}else{"generateContent"};
    let r=crate::local_llm::network::client(120)?
        .post(format!("{API}/{model}:{method}"))
        .header("x-goog-api-key",key).header("content-type","application/json")
        .body(wire).send().await.map_err(|_|HTTP)?;
    if !r.status().is_success(){return Err(HTTP)}
    if streaming {stream::read(r,id).await}else{complete::read(r,id).await}
}
