use super::*;
use std::net::IpAddr;
fn allowed(url:&Url)->bool{
    if !url.username().is_empty()||url.password().is_some()||url.query().is_some()||url.fragment().is_some(){return false}
    if url.scheme()=="https"{return true}
    if url.scheme()!="http"{return false}
    let host=url.host_str().unwrap_or_default().trim_matches(['[',']']);
    if host=="localhost"{return true}
    match host.parse::<IpAddr>(){
        Ok(IpAddr::V4(ip))=>ip.is_loopback()||ip.is_private()||ip.octets()[0]==100&&(64..128).contains(&ip.octets()[1]),
        Ok(IpAddr::V6(ip))=>ip.is_loopback(),_=>false
    }
}
pub(super) fn target(action:V)->Result<(Url,String),Fail>{
    let dir=std::env::current_dir().map_err(|_|unavailable())?;
    let load=|file:&str|disk::read(&dir.join(file),1024*1024).and_then(|b|disk::parse(&b)).unwrap_or_default();
    let config=load("config.json");
    let llm=&config["llm"];
    let default=json!({"id":"default","url":llm["url"],"models":[llm["agentModel"],llm["model"],llm["fastModel"]]});
    let saved=load("data/local-llm-servers.json");
    let id=text(&action["serverId"]);
    let model=text(&action["model"]);
    let server=std::iter::once(&default).chain(rows(&saved)).find(|s|
        (matches!(id,""|"auto"|"default-login")||s["id"]==id)&&
        !text(&s["url"]).is_empty()&&rows(&s["models"]).iter().any(|m|!text(m).is_empty())).ok_or_else(error)?;
    let selected=rows(&server["models"]).iter().map(text).find(|m|!m.is_empty()&&(model.is_empty()||*m==model)).ok_or_else(error)?;
    let root=text(&server["url"]).trim_end_matches('/');
    let prefix=if server["protocol"]=="openai"{""}else{"/v1"};
    let url=Url::parse(&format!("{root}{prefix}/chat/completions")).map_err(|_|error())?;
    if !allowed(&url){return Err(error())}
    Ok((url,selected.to_owned()))
}
