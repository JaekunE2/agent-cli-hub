use super::*;
fn url(v:&V)->&str{
    ["url","httpUrl","serverUrl"].iter().map(|k|s(v,k)).find(|k|!k.is_empty()).unwrap_or_default()
}
pub fn endpoint(v:&V)->V{
    let u=url(v);
    if u.is_empty(){
        return json!([v["command"],v.get("args").cloned().unwrap_or(json!([])),v.get("env").cloned().unwrap_or(json!({}))])
    }
    let mut h=json!({});
    for (name,val) in v["headers"].as_object().into_iter().flatten(){h[&name.to_lowercase()]=val.clone()}
    if h["authorization"].is_null()&&!s(v,"bearer_token").is_empty(){
        h["authorization"]=json!(format!("Bearer {}",s(v,"bearer_token")));
    }
    json!([u,h,s(v,"bearer_token_env_var")])
}
pub fn public(n:&str,v:&V,token:&str)->V{
    let mut args=vec![];
    let mut redact=false;
    for arg in v["args"].as_array().into_iter().flatten().filter_map(V::as_str){
        let low=arg.to_ascii_lowercase();
        let flag=low.starts_with('-')&&["token","key","pass","secret","auth","credential"]
            .iter().any(|key|low.contains(key));
        let mask=redact||flag && low.contains('=')||crate::redaction::clean(arg,token)!=arg;
        args.push(if mask{MASK}else{arg});
        redact=flag&&!low.contains('=');
    }
    let u=url(v);
    let display=if u.contains('@')||crate::redaction::clean(u,token)!=u{MASK.to_owned()}
        else if let Some((base,_))=u.split_once(['?','#']){format!("{base}?{MASK}")}
        else{u.to_owned()};
    let cmd=s(v,"command");
    let cmd=if crate::redaction::clean(cmd,token)!=cmd{MASK}else{cmd};
    let mut row=json!({"name":n,"transport":if u.is_empty(){"stdio"}else{"http"},"url":display,
        "command":cmd,"args":args,"hasBearerToken":!s(v,"bearer_token").is_empty()||!s(v,"bearer_token_env_var").is_empty(),"env":{},"headers":{},
        "enabled":v["enabled"]!=false,"targets":targets(v,true),"source":v.get("source").and_then(V::as_str).unwrap_or("vault"),
        "cliOnly":v["cliOnly"]==true,"autoEnable":v["autoEnable"]==true,"lazy":v["lazy"]==true,
        "sessionIsolation":v["sessionIsolation"].as_str().unwrap_or(if u.is_empty(){"per-session"}else{"shared"})});
    for k in ["env","headers"]{
        for (name,_) in v[k].as_object().into_iter().flatten(){row[k][name]=json!(MASK)}
    }
    row
}
