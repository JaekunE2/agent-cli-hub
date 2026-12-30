use serde_json::{Value,json};
use std::sync::OnceLock;
const BASE:&str="/plugins/mobile-web/";
const SCRIPTS:[&str;4]=["ui.js","push-device.js","push-error.js","push-ui.js"];
static LINKS:OnceLock<Vec<String>>=OnceLock::new();
fn links(config:&Value)->Vec<String>{
    let mut urls=vec![];
    for v in config["remoteUrls"].as_array().into_iter().flatten().take(32).chain([&config["homelink"]["url"]]){
        let Some(raw)=v.as_str().map(str::trim).filter(|s|s.len()<=1024)else{continue};
        let Ok(url)=reqwest::Url::parse(raw)else{continue};
        if matches!(url.scheme(),"https"|"http")&&url.host().is_some()&&url.username().is_empty()&&
            url.password().is_none()&&url.query().is_none()&&url.fragment().is_none()&&
            !raw.contains(['\\','\n','\r','\t'])&&!urls.iter().any(|s|s==raw){urls.push(raw.to_owned())}
    }
    urls
}
static ENABLED:OnceLock<bool>=OnceLock::new();
pub(crate) fn init(config:&Value){
    crate::plugins::init(config);
    let _=LINKS.set(links(config));
    let _=ENABLED.set(config["mobileWeb"]!=false);
}
pub(crate) fn enabled()->bool{ENABLED.get()!=Some(&false)}
pub(super) fn asset(url:&str)->Option<String>{
    let name=url.strip_prefix(BASE)?;
    if !enabled()||!SCRIPTS.contains(&name)&&!matches!(name,"sw.js"|"push-worker.js"){return None}
    Some(format!("plugins/mobile-web/{name}"))
}
pub(super) fn tags()->String{
    if !enabled(){return String::new()}
    SCRIPTS.iter().map(|s|format!(r#"<script src="{BASE}{s}"></script>"#)).collect::<Vec<_>>().join("\n")
}
pub(crate) fn state(local:bool)->Value{
    let mut result=crate::plugins::state(local);
    if !enabled(){return result}
    let urls=if local{LINKS.get().map_or(&[][..],Vec::as_slice)}else{&[]};
    result["mobileWeb"]=json!({"sw":"/plugins/mobile-web/sw.js","urls":urls,"push":crate::push::ready()});
    result
}
#[test]
fn local_config_urls_never_include_tokens(){
    let v=json!({"remoteUrls":["https://example.org","https://example.org","https://example.org/?t=private",
        "javascript:void(0)","https://name:secret@example.org","https://example.com/#key"],
        "homelink":{"url":"https://relay.example.org/path"}});
    assert_eq!(links(&v),vec!["https://example.org","https://relay.example.org/path"]);
    assert_eq!(state(false)["mobileWeb"]["urls"],json!([]));
}
