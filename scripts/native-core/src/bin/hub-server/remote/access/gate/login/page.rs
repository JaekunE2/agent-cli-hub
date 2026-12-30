use super::*;
pub(super) fn page(g:&Gate,bad:bool)->Response{
    let msg=if bad{"코드가 다릅니다. 다시 입력하세요."}else{"Hub PC에 표시된 일회용 코드를 입력하세요."};
    let html=format!(r#"<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Agent CLI Hub</title>
<style>body{{margin:2rem auto;padding:1rem;max-width:24rem;color-scheme:light dark;font:1rem system-ui}}
input,button{{box-sizing:border-box;width:100%;font:inherit;padding:1rem;margin-top:1rem}}</style>
<h1>Agent CLI Hub</h1><p role="status">{msg}</p><form action="/unlock" method="post">
<label>인증 코드 8자리<input name="code" inputmode="numeric" pattern="[0-9]{{8}}" required autocomplete="one-time-code" maxlength="8"></label>
<button type="submit">연결</button></form></html>"#);
    let code=if bad{Code::FORBIDDEN}else{Code::OK};
    (code,[("content-type","text/html; charset=utf-8"),("cache-control","private, no-store"),
        ("referrer-policy","same-origin"),("x-hub-gate",g.marker.as_str()),("content-security-policy",
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'")],html).into_response()
}
impl Login{
    pub(super) fn grant(&mut self)->Response{
        let Ok(key)=secret()else{return Code::SERVICE_UNAVAILABLE.into_response()};
        let tls=self.origin.starts_with("https://");
        let name=if tls{"__Host-hub"}else{"hub_vpn"};
        let cookie=format!("{name}={key}");
        let secure=if tls{"; Secure"}else{""};
        let value=format!("{cookie}; HttpOnly; Path=/; SameSite=Strict{secure}");
        if self.sessions.len()>=32{self.sessions.remove(0);}
        self.sessions.push(cookie);
        (Code::SEE_OTHER,[("set-cookie",value.as_str()),("location","/"),("cache-control","private, no-store"),
            ("referrer-policy","no-referrer")]).into_response()
    }
}
