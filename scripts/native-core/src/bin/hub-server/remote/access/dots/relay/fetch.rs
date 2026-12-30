use super::*;
async fn request(c:&reqwest::Client,url:String,body:Option<V>)->Result<Option<V>>{
    let r=match body{Some(v)=>c.post(url).json(&v),None=>c.get(url)};
    let mut res=match r.send().await{
        Err(e) if e.is_connect()=>return Ok(None),
        Ok(v) if v.status().is_success()=>v,
        _=>return Err(DISCONNECTED)
    };
    let mut raw=vec![];
    while let Some(chunk)=res.chunk().await.map_err(|_|DISCONNECTED)?{
        if raw.len()+chunk.len()>1024*1024{return Err(DISCONNECTED)}
        raw.extend(chunk);
    }
    let value=serde_json::from_slice::<V>(&raw).map_err(|_|DISCONNECTED)?;
    value.is_object().then_some(Some(value)).ok_or(DISCONNECTED)
}
pub(super) async fn proxy(port:u16,op:&str,body:Option<V>)->Result<V>{
    let c=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_millis(2500)).build().map_err(|_|IO)?;
    let origin=format!("http://127.0.0.1:{port}");
    let Some(v)=request(&c,format!("{origin}/health"),None).await?else{
        if op=="status"{return Ok(json!({"offline":true,"port":port}))}
        return Err(DISCONNECTED)
    };
    if v["app"]!="dots-relay"{return Err(DISCONNECTED)}
    request(&c,format!("{origin}/api/{op}"),body).await?.ok_or(DISCONNECTED)
}
