use super::*;

impl Reader{
    pub(crate) fn available(root:&Path,port:u16)->Option<Self>{
        if !CHECKS.lock().ok()?.iter().any(|((p,_),(_,check,_,approved))|
            *approved && p==root && check["ok"]==true){return None}
        let all=registry(root)?;
        let mut servers=HashMap::new();
        for (n,cfg) in all.as_object()?{
            if servers.len()>=16{break}
            let url=s(cfg,"url");
            if !valid(n)||!n.bytes().all(|b|b.is_ascii_alphanumeric()||b"-_.".contains(&b))
                ||cfg["cliOnly"]==true||!cfg["targets"].as_array().is_some_and(|v|v.iter().any(|t|t=="local"))
                ||!s(cfg,"bearer_token").is_empty()||!s(cfg,"bearer_token_env_var").is_empty()
                ||cfg["headers"].as_object().is_some_and(|v|!v.is_empty())
                ||url.contains(['?','$'])||wire::local(url,port).is_err()||!recent(root,n,cfg){continue}
            servers.insert(n.to_owned(),stamp(cfg));
        }
        (!servers.is_empty()).then_some(Self{root:root.to_owned(),port,servers})
    }
}

pub(super) fn registry(root:&Path)->Option<V>{
    let mcp=root.join("mcp");
    if !files::directory(&mcp).ok()?{return None}
    let data=files::read(&mcp.join("servers.json"),1048576).ok()??;
    serde_json::from_slice(data.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&data)).ok()
}
