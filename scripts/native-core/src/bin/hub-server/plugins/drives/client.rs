use super::*;

impl Drive{
    pub(super) fn request(&self,method:Method,op:&str)->Result<reqwest::RequestBuilder>{
        let client=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(3))
            .timeout(Duration::from_secs(if op=="file"{600}else{18})).build().map_err(|_|DOWN)?;
        Ok(client.request(method,format!("{}/api/{op}",self.base)))
    }
}

pub(super) async fn send(req:reqwest::RequestBuilder)->Result<reqwest::Response>{
    let r=req.send().await.map_err(|_|DOWN)?;
    match r.status(){
        Code::OK|Code::CREATED|Code::NO_CONTENT|Code::PARTIAL_CONTENT=>Ok(r),
        Code::CONFLICT=>Err((Code::CONFLICT,"같은 이름의 항목이 있습니다.")),
        Code::NOT_FOUND=>Err(UNKNOWN),
        Code::BAD_REQUEST=>Err(BAD),
        Code::PAYLOAD_TOO_LARGE=>Err(LIMIT),
        Code::FORBIDDEN|Code::UNAUTHORIZED=>Err((Code::FORBIDDEN,"드라이브 접근 권한을 확인하세요.")),
        _=>Err(DOWN),
    }
}

pub(super) async fn value(req:reqwest::RequestBuilder)->Result<V>{
    let mut r=send(req).await?;
    if r.status()==Code::NO_CONTENT{return Ok(json!({"ok":true}))}
    let mut data=vec![];
    while let Some(chunk)=r.chunk().await.map_err(|_|DOWN)?{
        if data.len()+chunk.len()>8*MIB{return Err(LIMIT)}
        data.extend_from_slice(&chunk);
    }
    let mut v:V=serde_json::from_slice(&data).map_err(|_|DOWN)?;
    if !v.is_object()||!v["error"].is_null(){return Err(DOWN)}
    for field in ["token","password","secret","authorization","cookie"]{
        if let Some(map)=v.as_object_mut(){map.remove(field);}
    }
    Ok(v)
}
