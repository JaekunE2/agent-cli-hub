use super::*;
use base64::{Engine,engine::general_purpose::URL_SAFE_NO_PAD};
mod refresh;
pub fn claims(token:&str)->V{
    token.split('.').nth(1).and_then(|t|URL_SAFE_NO_PAD.decode(t.trim_end_matches('=')).ok())
        .and_then(|b|serde_json::from_slice(&b).ok()).unwrap_or_default()
}
pub async fn codex(s:&App,a:&V)->Result<(String,String,V)>{
    let raw=text(&a["accessToken"]);
    if !raw.is_empty(){
        let c=claims(raw);
        if num(&c["exp"]).is_some_and(|t|t<Utc::now().timestamp() as f64){return Err("accessToken expired".into())}
        let id=a["accountId"].as_str().unwrap_or_else(||text(&c["https://api.openai.com/auth"]["chatgpt_account_id"]));
        return Ok((raw.into(),id.into(),c))
    }
    let data=load(s,a,false).await?;
    let token=text(&data["access_token"]);
    let mut c=claims(text(&data["id_token"]));
    if c.is_null(){c=claims(token)}
    Ok((token.into(),text(&data["account_id"]).into(),c))
}
pub async fn load(s:&App,a:&V,claude:bool)->Result<V>{
    let (path,slot,field)=if claude{("credentialsPath","claudeAiOauth","accessToken")}else{("authPath","tokens","access_token")};
    if text(&a[path]).is_empty(){return Err(format!("missing {path}"))}
    let file=store::expand(text(&a[path]));
    let active=|data:&V|{
        let token=text(&data[slot][field]);
        let expires=if claude{num(&data[slot]["expiresAt"]).unwrap_or_default()}
            else{num(&claims(token)["exp"]).unwrap_or(f64::INFINITY)*1000.};
        !token.is_empty()&&expires>(Utc::now().timestamp_millis()+60000) as f64
    };
    let data=store::read(&file)?;
    if active(&data){return Ok(data[slot].clone())}
    if a["refresh"]!=true||s.readonly||s.share{
        return Err(lang(s.en,"로그인을 갱신하세요","Refresh your CLI login"))
    }
    let _lock=s.refresh.lock().await;
    let data=store::read(&file)?;
    if active(&data){return Ok(data[slot].clone())}
    if text(&data[slot][field]).is_empty(){return Err("missing login".into())}
    refresh::renew(s,&file,&data,slot,claude).await
}
