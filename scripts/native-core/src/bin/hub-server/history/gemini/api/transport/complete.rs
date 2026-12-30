use super::*;

pub async fn read(mut r:reqwest::Response,id:&str)->Result<V> {
    let mut bytes=vec![];
    while let Some(chunk)=r.chunk().await.map_err(|_|HTTP)? {
        if bytes.len()+chunk.len()>MAX {return Err(FORMAT)}
        bytes.extend_from_slice(&chunk);
    }
    let reply:V=serde_json::from_slice(&bytes).map_err(|_|FORMAT)?;
    let answer=message(&reply)?;
    write::live::update(id,"",&reply["usageMetadata"])?;
    Ok(answer)
}

fn message(v:&V)->Result<V>{
    if !v["error"].is_null() || !v["promptFeedback"]["blockReason"].is_null(){return Err(HTTP)}
    let c=&v["candidates"][0];
    if !c["finishReason"].is_null() && c["finishReason"]!="STOP" {return Err(FORMAT)}
    let body=rows(&c["content"]["parts"]).iter().filter(|p|p["thought"].is_null()||p["thought"]==false)
        .filter_map(|p|p["text"].as_str()).collect::<String>();
    if body.trim().is_empty(){return Err(FORMAT)}
    Ok(json!({"role":"model","parts":[{"text":body}]}))
}

#[test]
fn only_visible_text(){
    let mut response=json!({"candidates":[{"finishReason":"STOP",
        "content":{"parts":[{"thought":true,"text":"private"},{"text":"answer"}]}}]});
    assert_eq!(message(&response).unwrap()["parts"][0]["text"],"answer");
    response["candidates"][0]["finishReason"]=json!("SAFETY");
    assert!(message(&response).is_err());
}
