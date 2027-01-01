use serde_json::{json,Value as V};
use std::{path::{Path,PathBuf},time::Duration,process::Child,fs};
use tokio::time::{sleep,timeout};
use tokio_tungstenite::{connect_async,tungstenite::Message,MaybeTlsStream,WebSocketStream};
use futures_util::{SinkExt,StreamExt};
type Result<T>=std::result::Result<T,&'static str>;
type WebSocket=WebSocketStream<MaybeTlsStream<tokio::net::TcpStream>>;
const ERROR:&str="검증용 브라우저 연결을 확인하세요.";
const TIME:&str="검증용 브라우저 응답이 지연되고 있습니다.";
mod launch;
pub use launch::executable;
mod intercept;
mod inspect;
mod screen;
pub type Assets=std::sync::Arc<dyn Fn(&str)->Option<(&'static str,Vec<u8>)>+Send+Sync>;
mod wire;
mod tab;
mod snapshot;
mod input;
pub use snapshot::{Control,View};
pub struct Browser{
    socket:WebSocket,
    process:launch::Process,
    profile:tempfile::TempDir,
    seq:u64,
    session:String,
    origin:String,
    downloads:Vec<V>,
    assets:Option<Assets>,
    secret:Option<String>,
    pub incidents:Vec<String>,
    pub console_errors:usize,
    pub page_errors:usize,
    pub capture:Option<std::sync::mpsc::SyncSender<String>>,
    pub network:Vec<V>,pub step:usize,pub activity:u64,
}
fn validate_loopback(origin:&str)->Result<()>{
    let port=origin.strip_prefix("http://127.0.0.1:").ok_or(ERROR)?
        .parse::<u16>().map_err(|_|ERROR)?;
    if port==0||origin!=format!("http://127.0.0.1:{port}"){return Err(ERROR)}
    Ok(())
}
impl Browser{
    pub async fn open(origin:&str)->Result<Self>{
        validate_loopback(origin)?;
        Self::start(origin,None,None).await
    }
    pub async fn open_dynamic(origin:&str,secret:&str)->Result<Self>{
        validate_loopback(origin)?;
        if secret.is_empty()||secret.contains(['\0','\r','\n']){return Err(ERROR)}
        Self::start(origin,None,Some(secret.to_owned())).await
    }
    pub async fn isolated(assets:Assets)->Result<Self>{
        Self::start("https://preview.invalid",Some(assets),None).await
    }
    pub fn retarget(&mut self,origin:&str,secret:&str)->Result<()>{
        validate_loopback(origin)?;
        if secret.is_empty()||secret.contains(['\0','\r','\n']){return Err(ERROR)}
        self.origin=origin.to_owned();
        self.secret=Some(secret.to_owned());
        Ok(())
    }
    async fn start(origin:&str,assets:Option<Assets>,secret:Option<String>)->Result<Self>{
        let (process,profile,socket)=launch::start().await?;
        let mut b=Self{socket,process,profile,seq:0,session:String::new(),origin:origin.into(),downloads:vec![],assets,secret,incidents:vec![],console_errors:0,page_errors:0,network:vec![],step:0,activity:0,capture:None};
        if let Err(e)=b.attach().await{b.close().await;return Err(e)}
        Ok(b)
    }
    pub async fn close(mut self){
        let _=timeout(Duration::from_secs(2),self.call(false,"Browser.close",json!({}))).await;
        for _ in 0..100{
            if self.process.exited(){
                let _=self.profile.close();
                return
            }
            sleep(Duration::from_millis(30)).await;
        }
    }
}
