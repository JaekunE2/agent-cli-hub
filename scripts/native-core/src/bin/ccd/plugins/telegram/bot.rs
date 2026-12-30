use super::*;
pub(super) fn client(c:&settings::Settings)->Result<reqwest::Client>{
    let mut h=reqwest::Client::builder().no_proxy().connect_timeout(Duration::from_secs(5))
        .redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(30));
    if !c.proxy.is_empty(){
        let p=reqwest::Url::parse(&c.proxy).map_err(|_|BAD)?;
        if !matches!(p.scheme(),"http"|"https")||p.host_str().is_none()||!p.username().is_empty()||
            p.password().is_some()||p.query().is_some()||p.fragment().is_some()||p.path()!="/"{return Err(BAD.into())}
        h=h.proxy(reqwest::Proxy::https(p).map_err(|_|BAD)?);
    }
    h.build().map_err(|_|FAIL.into())
}
impl Bridge<'_>{
    pub(super) async fn call(&self,method:&str,value:V)->Result<V>{
        if !matches!(method,"getMe"|"getUpdates"|"sendMessage"|"answerCallbackQuery"){return Err(BAD.into())}
        let url=format!("https://api.telegram.org/bot{}/{method}",self.cfg.token);
        let mut r=self.http.post(url).json(&value).send().await.map_err(|_|FAIL)?;
        if !r.status().is_success(){return Err(FAIL.into())}
        let mut bytes=vec![];
        while let Some(part)=r.chunk().await.map_err(|_|FAIL)?{
            if bytes.len()+part.len()>1024*1024{return Err(FAIL.into())}
            bytes.extend_from_slice(&part)
        }
        let mut v:V=serde_json::from_slice(&bytes).map_err(|_|FAIL)?;
        if v["ok"]!=true{return Err(FAIL.into())}
        Ok(v["result"].take())
    }
    pub(super) async fn message(&self,id:i64,s:&str,buttons:V)->Result<V>{
        if !self.cfg.users.contains(&id){return Err(BAD.into())}
        let safe=self.hub.sanitized(s).replace(&self.cfg.token,"[REDACTED]");
        let mut msg=json!({"chat_id":id,"text":safe.chars().take(1900).collect::<String>(),
            "disable_web_page_preview":true,"protect_content":true});
        if buttons.is_object(){msg["reply_markup"]=buttons}
        self.call("sendMessage",msg).await
    }
}
