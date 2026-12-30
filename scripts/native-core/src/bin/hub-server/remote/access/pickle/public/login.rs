use super::*;
pub(super) fn run(h:&HeaderMap,m:&Method,path:&str,b:&V,origin:&str,prefix:&str)->Result<Response>{
    if m==Method::GET&&path=="login"{
        let html=format!(r#"<h1>피클 작업 요청함</h1><form action="{prefix}/login" method="post">
<label>아이디<input name="user" autocomplete="username" required></label>
<label>비밀번호<input name="password" type="password" autocomplete="current-password" required></label>
<button>로그인</button></form>"#);
        return Ok(page::html(html))
    }
    if m!=Method::POST{return Err(DENY)}
    let (token,age)=if path=="login"{
        (auth::sign_in(text(&b["user"]),text(&b["password"]),true)?,2592000)
    }else{
        auth::logout(h)?;
        (String::new(),0)
    };
    let tls=if origin.starts_with("https://"){"; Secure"}else{""};
    let value=format!("pk_s={token}; Path={prefix}/; Max-Age={age}; SameSite=Lax; HttpOnly{tls}");
    Ok((Code::SEE_OTHER,[("set-cookie",value.as_str()),("location",&format!("{prefix}/")),
        ("referrer-policy","no-referrer"),("cache-control","no-store")]).into_response())
}
