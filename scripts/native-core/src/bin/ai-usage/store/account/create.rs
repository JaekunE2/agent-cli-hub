use super::*;
pub fn new(b:&V,share:bool)->Result<V>{
    let kind=text(&b["type"]);
    if !matches!(kind,"claude"|"claude-token"|"cursor"|"codex"|"openai-api"|"gemini"|"meshy"){
        return Err("invalid account type".into())
    }
    let mut bytes=[0u8;16];
    getrandom::fill(&mut bytes).map_err(|_|"account ID unavailable")?;
    bytes[6]=(bytes[6]&15)|64;
    bytes[8]=(bytes[8]&63)|128;
    let hex=format!("{:032x}",u128::from_be_bytes(bytes));
    let mut a=json!({"id":format!("{}-{}-{}-{}-{}",&hex[..8],&hex[8..12],&hex[12..16],&hex[16..20],&hex[20..])});
    for k in ["type","label","credentialsPath","sessionToken","authPath","accessToken","accountId","adminKey",
        "monthlyBudget","token","tokenPath","apiKey","keyPath","accountUuid","configPath","owner","monthlyCredits","refresh"]{
        if let Some(v)=b.get(k){
            if v.is_null()||v.as_str().is_some_and(|x|x.trim().is_empty()){continue}
            if share&&k.ends_with("Path"){return Err("local files unavailable in shared mode".into())}
            if v.is_object()||v.is_array(){return Err("invalid field".into())}
            a[k]=v.as_str().map(|x|json!(x.trim())).unwrap_or_else(||v.clone());
        }
    }
    for key in ["token","apiKey","adminKey"]{
        let v=text(&a[key]).to_lowercase();
        if v.starts_with("https://")||v.starts_with("http://"){return Err("expected a key, not a URL".into())}
    }
    if kind=="claude-token"&&!a["token"].is_null()&&!text(&a["token"]).starts_with("sk-ant-oat01-"){
        return Err("invalid Claude token format".into())
    }
    if kind=="openai-api"&&!a["adminKey"].is_null()&&!text(&a["adminKey"]).starts_with("sk-admin-"){
        return Err("OpenAI Admin key required".into())
    }
    Ok(a)
}
