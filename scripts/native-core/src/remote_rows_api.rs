use crate::remote_rows::{Cache,hash};
use napi_derive::napi;
#[napi]
pub struct RemoteRows(Cache);
#[napi]
impl RemoteRows{
    #[napi(constructor)]
    pub fn new()->Self{Self(Cache::default())}
    #[napi]
    pub fn compare(&mut self,scope:String,fields:Vec<String>,rows:Vec<Vec<String>>,previous:String)->Option<String>{
        let keys=rows.into_iter().map(|items|items.into_iter().map(|v|hash(v.as_bytes())).collect()).collect();
        self.0.compare(scope,fields,keys,&previous).map(|v|v.to_string())
    }
}
