use super::*;
use percent_encoding::{percent_decode_str,utf8_percent_encode,NON_ALPHANUMERIC};
pub async fn usage(s:&App,a:&V)->Result<V>{
    let raw=percent_decode_str(text(&a["sessionToken"]).trim()).decode_utf8().map_err(|_|"invalid Cursor session")?;
    let (id,token)=raw.split_once("::").filter(|(id,t)|!id.is_empty()&&!t.is_empty()).ok_or("invalid Cursor session")?;
    if num(&login::claims(token)["exp"]).is_some_and(|t|t<Utc::now().timestamp() as f64){
        return Err(lang(s.en,"Cursor 세션이 만료되었습니다","Cursor session expired"))
    }
    let cookie=format!("WorkosCursorSessionToken={}",utf8_percent_encode(&raw,NON_ALPHANUMERIC));
    let req=|path:&str|s.http.get(format!("https://cursor.com/api/{path}"))
        .header("Cookie",&cookie).header("Origin","https://cursor.com").header("Referer","https://cursor.com/dashboard");
    let (summary,stripe,me)=tokio::join!(get(req("usage-summary")),get(req("auth/stripe")),get(req("auth/me")));
    let u=summary?;
    let b=stripe.unwrap_or_default();
    let email=&me.unwrap_or_default()["email"];
    let report=meters::cursor::report(&u,&b,email,&V::Null,s.en);
    if !rows(&report["meters"]).is_empty(){return Ok(report)}
    let old=get(req("usage").query(&[("user",id)])).await?;
    Ok(meters::cursor::report(&u,&b,email,&old,s.en))
}
