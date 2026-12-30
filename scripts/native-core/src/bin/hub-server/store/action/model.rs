use super::*;
use reqwest::{Client,Url,redirect::Policy};
mod registry;
fn error()->Fail{bad("등록된 로컬 LLM 서버와 모델을 확인하세요.")}

pub(super) async fn answer(t:&mut Task)->Result<String,Fail>{
    let action=t.action.clone();
    let (url,model)=spawn_blocking(move||registry::target(action)).await.map_err(|_|unavailable())??;
    let prompt=params::expand(text(&t.action["prompt"]),&t.vars,false)?;
    let prompt=crate::redaction::clean(prompt.trim(),&t.hub.auth.token);
    if prompt.is_empty(){return Err(bad("로컬 모델에 전달할 내용이 없습니다."))}
    let client=Client::builder().no_proxy().redirect(Policy::none()).build().map_err(|_|error())?;
    let body=json!({"model":model,"stream":false,"messages":[{"role":"user","content":prompt}]});
    let call=async{
        let mut res=client.post(url).json(&body).send().await.map_err(|_|error())?;
        if !res.status().is_success(){return Err(error())}
        let mut bytes=Vec::new();
        while let Some(chunk)=res.chunk().await.map_err(|_|error())?{
            if bytes.len()+chunk.len()>2*1024*1024{return Err(error())}
            bytes.extend_from_slice(&chunk);
        }
        let reply=disk::parse(&bytes).ok_or_else(error)?;
        let s=text(&reply["choices"][0]["message"]["content"]);
        if s.is_empty(){return Err(error())}
        Ok(s.chars().take(32000).collect())
    };
    let cancelled=async{
        while !t.lease.cancelled(){tokio::time::sleep(Duration::from_millis(100)).await}
    };
    tokio::select!{
        response=call=>response,
        _=cancelled=>Err(error()),
        _=tokio::time::sleep(t.timeout)=>{t.row["reason"]=json!("TIMEOUT");Err(error())}
    }
}
