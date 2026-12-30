use super::*;

// Convert only transport fields. Vault metadata must not become CLI options.
pub(super) fn fields(cli:&str,cfg:&V)->R<V>{
    let mut out=json!({});
    if s(cfg,"url").is_empty(){
        out["command"]=cfg["command"].clone();
        out["args"]=cfg.get("args").cloned().unwrap_or_else(||json!([]));
        if cfg["env"].is_object(){out["env"]=cfg["env"].clone()}
    }else{
        if !s(cfg,"bearer_token_env_var").is_empty(){return Err(BAD)}
        out["url"]=cfg["url"].clone();
        if cli=="claude"{out["type"]=json!("http")}
        let mut headers=cfg["headers"].as_object().cloned().unwrap_or_default();
        let bearer=s(cfg,"bearer_token");
        if !bearer.is_empty()&&!headers.keys().any(|k|k.eq_ignore_ascii_case("authorization")){
            headers.insert("Authorization".into(),json!(format!("Bearer {bearer}")));
        }
        if !headers.is_empty(){
            out[if cli=="codex"{"http_headers"}else{"headers"}]=V::Object(headers)
        }
    }
    if out.to_string().contains('$'){return Err(BAD)}
    Ok(out)
}
pub(super) fn render(name:&str,body:&V)->R<String>{
    let mut out=format!("[mcp_servers.{}]\n",json!(name));
    for (key,value) in body.as_object().ok_or(IO)?{
        let raw=if let Some(rows)=value.as_object(){
            let fields=rows.iter().map(|(k,v)|format!("{} = {}",json!(k),v))
                .collect::<Vec<_>>().join(", ");
            format!("{{ {fields} }}")
        }else{value.to_string()};
        out.push_str(&format!("{key} = {raw}\n"));
    }
    Ok(out)
}
