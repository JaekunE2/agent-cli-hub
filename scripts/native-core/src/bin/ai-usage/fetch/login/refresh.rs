use super::*;
pub async fn renew(s:&App,file:&Path,before:&V,slot:&str,claude:bool)->Result<V>{
    let (url,id,k)=if claude{
        ("https://platform.claude.com/v1/oauth/token","9d1c250a-e61b-44d9-88ed-5944d1962f5e","refreshToken")
    }else{
        ("https://auth.openai.com/oauth/token","app_EMoamEEZ73f0CkXaXp7hrann","refresh_token")
    };
    if text(&before[slot][k]).is_empty(){return Err("login required".into())}
    let mut payload=json!({"grant_type":"refresh_token","refresh_token":before[slot][k],"client_id":id});
    if !claude{payload["scope"]=json!("openid profile email")}
    let r=get(s.http.post(url).json(&payload)).await?;
    if text(&r["access_token"]).is_empty(){return Err("refresh response incomplete".into())}
    let mut next=before.clone();
    if !text(&r["refresh_token"]).is_empty(){next[slot][k]=r["refresh_token"].clone()}
    if claude{
        next[slot]["accessToken"]=r["access_token"].clone();
        let secs=r["expires_in"].as_i64().unwrap_or(3600).clamp(1,31536000);
        next[slot]["expiresAt"]=json!(Utc::now().timestamp_millis()+secs*1000);
    }else{
        next[slot]["access_token"]=r["access_token"].clone();
        if !text(&r["id_token"]).is_empty(){next[slot]["id_token"]=r["id_token"].clone()}
        next["last_refresh"]=json!(now());
    }
    if store::read(file)?!=*before{return Err("login changed during refresh".into())}
    store::save(file,&next)?;
    Ok(next[slot].clone())
}
