use crate::usage::Usage;
use napi_derive::napi;
use napi::{Error,Result};
#[napi_derive::module_init]
fn usage_runtime(){
    if let Ok(rt)=tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build(){
        napi::bindgen_prelude::create_custom_tokio_runtime(rt);
    }
}
#[napi]
pub struct UsageClient{inner:Usage}
#[napi]
impl UsageClient{
    #[napi(constructor)]
    pub fn new(url:String)->Result<Self>{
        Usage::new(&url).map(|inner|Self{inner}).map_err(Error::from_reason)
    }
    #[napi]
    pub fn local(&self)->bool{self.inner.local}
    #[napi]
    pub fn clear(&self){self.inner.invalidate()}
    #[napi]
    pub async fn check(&self,force:bool)->String{self.inner.health(force).await.to_string()}
    #[napi]
    pub async fn report(&self,force:bool)->String{self.inner.report(force).await.to_string()}
    #[napi]
    pub async fn accounts(&self,input:Option<String>)->Result<String>{
        let body=input.map(|s|serde_json::from_str(&s)).transpose().map_err(|_|Error::from_reason("invalid account request"))?;
        let result=self.inner.accounts(body).await;
        Ok(serde_json::to_string(&result).unwrap())
    }
}
