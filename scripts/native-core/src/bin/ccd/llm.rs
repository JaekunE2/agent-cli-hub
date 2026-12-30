use super::*;
use std::{fs,io::{Read,Write},path::Path};
mod network;
mod models;
mod input;
pub(crate) use input::prompt;
mod output;
mod request;
pub(crate) mod store;
mod agent;
#[path="../hub-server/structured/provider/stream/filter.rs"]
mod filter;

pub async fn run(a:&Args)->Result<()>{
    let dir=store::root()?;
    let mode=a.pos(1);
    if mode=="rules"{return store::rules(a,&dir)}
    if mode=="tools"{return store::tools(a,&dir)}
    let cfg=store::config(&dir)?;
    let remote=network::Endpoint::new(a.or("url",text(&cfg["url"])))?;
    if matches!(mode,"ls"|"models"){return models::list_all(&remote,a).await}
    let use_agent=mode=="agent";
    if a.has("trust-new-tools")||a.has("allow-hub-actions"){
        return Err("이 실행에서는 새 코드와 Hub 작업을 자동 허용할 수 없습니다.".into())
    }
    let policy=if use_agent{
        let plan=agent::Policy::prepare(a,&cfg,&dir,&remote)?;
        if a.has("dry"){return Ok(())}
        Some(plan)
    }else{None};
    let model=models::select(a,&cfg,use_agent)?;
    let prompt=input::prompt(a,if use_agent{2}else{1})?;
    let mut messages=vec![];
    if a.has("system"){messages.push(json!({"role":"system","content":a.need("system")?}))}
    messages.push(json!({"role":"user","content":prompt}));
    let caps=remote.fetch("/api/show",Some(&json!({"model":model}))).await?;
    let has=|name:&str|list(&caps["capabilities"]).iter().any(|v|v==name);
    let mut body=json!({"model":model,"messages":messages});
    if cfg["model"]!=model&&cfg["fastModel"]!=model{body["keep_alive"]=json!("10m")}
    let think=models::think(a,model,has("thinking"),use_agent)?;
    if let Some(policy)=policy{
        if !has("tools"){return Err("선택한 모델은 도구를 지원하지 않습니다.".into())}
        if a.has("image"){return Err("이미지는 일반 ccd llm 요청에서 사용할 수 있습니다.".into())}
        if !think.is_null(){body["think"]=think}
        return agent::run(a,policy,&dir,&remote,body).await
    }
    if a.has("image")&&!has("vision"){return Err("선택한 모델은 이미지를 지원하지 않습니다.".into())}
    request::run(a,&remote,body,think).await
}
