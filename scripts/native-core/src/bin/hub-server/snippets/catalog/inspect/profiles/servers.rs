use super::*;
use serde::Deserialize;
use std::collections::BTreeMap;
#[derive(Deserialize,Default)]
struct Config{
    #[serde(default,alias="mcpServers")]
    mcp_servers:BTreeMap<String,Server>
}
#[derive(Deserialize,serde::Serialize,Default)]
#[serde(default)]
struct Server{
    #[serde(alias="httpUrl",alias="serverUrl")]
    url:String,
    command:String,args:Vec<String>,env:BTreeMap<String,String>,
    #[serde(alias="http_headers")]
    headers:BTreeMap<String,String>,
    bearer_token:String,
    #[serde(skip_serializing_if="String::is_empty")]
    bearer_token_env_var:String,
    startup_timeout_sec:Option<f64>,tool_timeout_sec:Option<f64>,
    enabled:Option<bool>,
    disabled:Option<bool>,
}
pub fn load(path:&Path,cli:&str,out:&mut BTreeMap<String,V>)->bool{
    let Ok(Some(body))=text(path) else{return false};
    parse(&body,cli,out)
}
pub fn parse(body:&str,cli:&str,out:&mut BTreeMap<String,V>)->bool{
    let raw=body.trim_start_matches('\u{feff}');
    let cfg:Option<Config>=if cli=="codex"{toml::from_str(raw).ok()}else{serde_json::from_str(raw).ok()};
    if let Some(cfg)=cfg{
        for (n,mut row) in cfg.mcp_servers{
            if !valid(&n)||out.contains_key(&n){continue}
            if row.disabled==Some(true){row.enabled=Some(false)}
            out.insert(n,json!(row));
        }
    }else{return false}
    true
}
