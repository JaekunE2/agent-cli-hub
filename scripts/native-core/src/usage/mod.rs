use reqwest::{Client,RequestBuilder,Url};
use serde_json::{Value as V,json};
use std::{time::{Duration,Instant},sync::Mutex};
use tokio::sync::Mutex as Async;
mod health;
mod report;
mod accounts;
mod sanitize;

pub struct Usage{
    pub base:String,
    http:Client,
    pub local:bool,
    status:Mutex<V>,
    checking:Async<Option<Instant>>,
    loading:Async<()>,
    cache:Mutex<report::Cache>
}
pub fn millis()->i64{chrono::Utc::now().timestamp_millis()}
impl Usage{
    pub fn new(url:&str)->Result<Self,String>{
        let parsed=Url::parse(url).ok().filter(|u|matches!(u.scheme(),"http"|"https")
            &&u.username().is_empty()&&u.password().is_none()&&u.query().is_none()
            &&u.fragment().is_none()&&u.port()!=Some(0));
        let local=parsed.as_ref().is_some_and(|u|u.scheme()=="http"&&matches!(u.host_str(),Some("localhost"|"127.0.0.1"))
            &&u.path()=="/");
        let base=parsed.map(|u|u.as_str().trim_end_matches('/').to_owned()).unwrap_or_default();
        let mut builder=Client::builder().redirect(reqwest::redirect::Policy::none());
        if local{builder=builder.no_proxy()}
        let http=builder.build().map_err(|_|"usage client unavailable")?;
        Ok(Self{base,http,local,
            status:Mutex::new(json!({"state":"checking","ok":false})),
            checking:Async::new(None),loading:Async::new(()),cache:Default::default()})
    }
}
async fn response(req:RequestBuilder)->Result<(u16,V),&'static str>{
    let mut r=req.send().await.map_err(failure)?;
    let status=r.status().as_u16();
    let mut buf=Vec::new();
    while let Some(bytes)=r.chunk().await.map_err(failure)?{
        if buf.len()+bytes.len()>4*1024*1024{return Err("unexpected")}
        buf.extend(bytes);
    }
    Ok((status,serde_json::from_slice(&buf).map_err(|_|"unexpected")?))
}
fn failure(e:reqwest::Error)->&'static str{
    use std::error::Error;
    if e.is_timeout(){return "delayed"}
    let mut next=e.source();
    while let Some(c)=next{
        if c.downcast_ref::<std::io::Error>().is_some_and(|v|v.kind()==std::io::ErrorKind::ConnectionRefused){return "refused"}
        next=c.source();
    }
    "unknown"
}
