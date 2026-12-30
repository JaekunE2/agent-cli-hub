use super::*;
mod headers;
pub async fn usage(s:&App,a:&V)->Result<V>{
    let auth=login::load(s,a,true).await?;
    let req=|name:&str|s.http.get(format!("https://api.anthropic.com/api/oauth/{name}"))
        .bearer_auth(text(&auth["accessToken"])).header("anthropic-beta","oauth-2025-04-20")
        .header("user-agent","ai-usage-dashboard");
    use sha2::{Digest,Sha256};
    let key=Sha256::digest(text(&auth["accessToken"])).to_vec();
    let profile=async {
        if let Some((_,p))=s.profiles.lock().await.get(&key).filter(|(at,_)|at.elapsed().as_secs()<3600){
            return p.clone()
        }
        let Ok(p)=get(req("profile")).await else{return V::Null};
        let mut profiles=s.profiles.lock().await;
        profiles.retain(|_,(at,_)|at.elapsed().as_secs()<3600);
        profiles.insert(key,(Instant::now(),p.clone()));
        p
    };
    let (usage,p)=tokio::join!(get(req("usage")),profile);
    if !s.share&&!s.readonly{
        if let (Some(id),Some(email))=(p["organization"]["uuid"].as_str(),p["account"]["email"].as_str()){
            let _lock=s.write.lock().await;
            let file=s.dir.join("org-emails.json");
            if let Ok(mut map)=if file.exists(){store::read(&file)}else{Ok(json!({}))}{
                if map[id]!=email{map[id]=json!(email);let _=store::save(&file,&map);}
            }
        }
    }
    Ok(meters::claude::report(&usage?,&p,&auth,s.en))
}
pub async fn long(s:&App,a:&V)->Result<V>{
    let req=s.http.post("https://api.anthropic.com/v1/messages").bearer_auth(key(a,"token","tokenPath")?)
        .header("anthropic-beta","oauth-2025-04-20").header("anthropic-version","2023-06-01")
        .json(&json!({"model":"claude-haiku-4-5","max_tokens":1,
            "system":"You are Claude Code, Anthropic's official CLI for Claude.",
            "messages":[{"role":"user","content":"hi"}]}));
    let r=req.send().await.map_err(|_|"Claude usage unavailable")?;
    let owner=text(&a["owner"]);
    let map=if s.share{V::Null}else{store::read(&s.dir.join("org-emails.json")).unwrap_or_default()};
    headers::parse(r.headers(),owner,&map,s.en).ok_or_else(||format!("HTTP {}",r.status().as_u16()))
}
