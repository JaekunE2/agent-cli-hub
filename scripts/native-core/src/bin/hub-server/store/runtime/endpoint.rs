use super::*;
use std::net::{Ipv4Addr,Ipv6Addr};

// Never send template secrets, credentials, query strings or DNS names to a health endpoint.
pub(super) fn addresses(app:&V)->Option<Vec<SocketAddr>>{
    let raw=text(&app["entryUrl"]).trim();
    if raw.is_empty(){
        return (app["type"]!="url"&&text(&app["healthPath"]).is_empty()).then(Vec::new)
    }
    if raw.len()>8192||raw.contains('\\')||raw.chars().any(char::is_control){return None}
    let scheme=raw.split_once("://")?.0;
    let authority=raw.split_once("://")?.1.split(['/','?','#']).next()?;
    static SLOT:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||
        regex::Regex::new(r"\{\{([a-zA-Z0-9_.-]+)\}\}").unwrap());
    let host=SLOT.replace_all(authority,|m:&regex::Captures|{
        let k=&m[1];
        let value=app["env"].get(k).or_else(||
            rows(&app["settings"]).iter().find(|f|f["key"]==k).map(|f|&f["default"]));
        value.and_then(|v|v.as_str()).filter(|s|s.len()<=32).unwrap_or("!").to_string()
    });
    if host.contains(['@','/','?','#','\\','!','{','}'])||host.ends_with(':'){return None}
    let url=reqwest::Url::parse(&format!("{scheme}://{host}")).ok()?;
    let port=url.port_or_known_default().filter(|n|*n>0)?;
    let ip4=SocketAddr::from((Ipv4Addr::LOCALHOST,port));
    let ip6=SocketAddr::from((Ipv6Addr::LOCALHOST,port));
    let addrs=match url.host_str()?{
        "127.0.0.1"=>vec![ip4],
        "[::1]"=>vec![ip6],
        "localhost"=>vec![ip4,ip6],
        _ if !text(&app["healthPath"]).is_empty()=>return None,
        _=>return Some(Vec::new())
    };
    (url.scheme()=="http").then_some(addrs)
}
