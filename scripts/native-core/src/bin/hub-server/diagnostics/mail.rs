use super::*;
use std::path::PathBuf;
fn payload(cfg:&Value,entry:&Value,version:&str)->Option<Value>{
    let address=|s:&str|s.len()<=254&&s.split_once('@').is_some_and(|(a,b)|!a.is_empty()&&!b.is_empty()&&!b.contains('@'))
        &&!s.contains([',',';','<','>'])&&!s.chars().any(|c|c.is_whitespace()||c.is_control());
    if cfg["enabled"]!=true||!address(cfg["from"].as_str()?)||!address(cfg["to"].as_str()?){return None}
    let tag=match entry["tag"].as_str()?{
        t@("uncaughtException"|"config-read"|"search-index"|"project-recovery"|"http-request"|"ui-preload")=>t,
        _=>"server"
    };
    let code=match entry["code"].as_str()?{
        c@("EACCES"|"EPERM"|"EADDRINUSE"|"ENOMEM"|"ENOSPC"|"EMFILE"|"ENOENT"|"ECONNREFUSED"|"ETIMEDOUT"|"PANIC")=>c,
        _=>"Error"
    };
    let at=entry["at"].as_i64()?;
    let os=std::env::consts::OS;
    Some(json!({"from":cfg["from"],"to":[cfg["to"]],"subject":format!("Agent CLI Hub - {tag}"),
        "text":format!("{at}\n{version}\n{os}\n{tag}\n{code}")}))
}
fn config()->Option<(String,String,Value)>{
    let dir=PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("Agent CLI Hub");
    if !dir.is_absolute()||!crate::library::files::directory(&dir).ok()?{return None}
    let data=crate::library::files::read(&dir.join("error-mail.json"),16384).ok()??;
    let cfg:Value=serde_json::from_slice(&data).ok()?;
    let key=cfg["apiKey"].as_str()?.trim();
    if key.is_empty()||!key.bytes().all(|c|c.is_ascii_graphic()){return None}
    Some((key.to_owned(),crate::store::hub_version(),cfg))
}
pub(super) fn attempt(entry:&Value,next:&mut i64){
    let now=crate::usage::millis();
    if now<*next{return}
    *next=now+600000;
    let e=entry.clone();
    tokio::spawn(async move{
        let Some((key,version,cfg))=tokio::task::spawn_blocking(config).await.ok().flatten()else{return};
        let Some(body)=payload(&cfg,&e,&version)else{return};
        let Ok(c)=reqwest::Client::builder().timeout(std::time::Duration::from_secs(5))
            .redirect(reqwest::redirect::Policy::none()).build()else{return};
        if !c.post("https://api.resend.com/emails").bearer_auth(key).json(&body).send().await.is_ok_and(|r|r.status().is_success()){
            eprintln!("Error mail delivery failed");
        }
    });
}
#[cfg(test)]mod tests;
