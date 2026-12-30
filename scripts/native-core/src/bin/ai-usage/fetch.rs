use super::*;
use reqwest::RequestBuilder;
mod login;
mod claude;
mod cursor;
mod costs;

pub async fn get(req:RequestBuilder)->Result<V>{
    let mut res=req.send().await.map_err(|e|if e.is_timeout(){"timeout"}else{"connection failed"})?;
    if !res.status().is_success(){return Err(format!("HTTP {}",res.status().as_u16()))}
    let mut data=Vec::new();
    while let Some(bytes)=res.chunk().await.map_err(|_|"incomplete response")?{
        if data.len()+bytes.len()>8*1024*1024{return Err("response too large".into())}
        data.extend(bytes);
    }
    serde_json::from_slice::<V>(&data).ok().filter(V::is_object).ok_or_else(||"invalid JSON response".into())
}
fn key(a:&V,k:&str,path:&str)->Result<String>{
    let mut value=text(&a[k]).trim().to_owned();
    if value.is_empty()&&!text(&a[path]).is_empty(){
        value=fs::read_to_string(store::expand(text(&a[path]))).map_err(|_|"cannot read configured file")?.trim().into();
    }
    if value.is_empty(){return Err("missing account configuration".into())}
    Ok(value)
}
pub async fn provider(s:&App,a:&V)->Result<V>{
    match text(&a["type"]){
        "codex"=>{
            let (token,id,claims)=login::codex(s,a).await?;
            let mut req=s.http.get("https://chatgpt.com/backend-api/wham/usage")
                .bearer_auth(token).header("user-agent","codex_cli_rs/0.40.0").header("accept","application/json");
            if !id.is_empty(){req=req.header("ChatGPT-Account-Id",id)}
            Ok(meters::codex::report(&get(req).await?,&claims,s.en))
        }
        "claude"=>claude::usage(s,a).await,
        "claude-token"=>claude::long(s,a).await,
        "cursor"=>cursor::usage(s,a).await,
        "openai-api"=>costs::usage(s,a).await,
        "gemini"=>{
            let req=s.http.get("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000")
                .header("x-goog-api-key",key(a,"apiKey","keyPath")?);
            Ok(meters::api::gemini(&get(req).await?,s.en))
        }
        "meshy"=>{
            let req=s.http.get("https://api.meshy.ai/openapi/v1/balance").bearer_auth(key(a,"apiKey","keyPath")?);
            meters::api::meshy(&get(req).await?,a,s.en)
        }
        _=>Err("unknown provider".into())
    }
}
