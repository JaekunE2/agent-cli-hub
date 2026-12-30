use axum::{Router,Json,extract::{State,Request},http::StatusCode,response::{Response,IntoResponse}};
use std::{env,fs,io::Write,path::{Path,PathBuf},sync::Arc,time::{Duration,Instant}};
use serde_json::{json,Value as V};
use chrono::{Utc,DateTime,SecondsFormat};
use reqwest::Client;
use tokio::sync::Mutex;
#[path="../../claude_limits.rs"] mod claude_limits;
mod web;
mod store;
mod cache;
mod fetch;
mod meters;
#[cfg(test)]mod tests;

type Result<T>=std::result::Result<T,String>;
type App=Arc<Dashboard>;
struct Dashboard{
    dir:PathBuf,hub:PathBuf,port:u16,share:bool,readonly:bool,en:bool,
    http:Client,refresh:Mutex<()>,write:Mutex<()>,cache:cache::Cache,profiles:Mutex<std::collections::HashMap<Vec<u8>,(Instant,V)>>
}
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn now()->String{Utc::now().to_rfc3339_opts(SecondsFormat::Millis,true)}
fn num(v:&V)->Option<f64>{v.as_f64().or_else(||text(v).parse().ok()).filter(|x|x.is_finite())}
fn rows(v:&V)->&[V]{v.as_array().map(Vec::as_slice).unwrap_or_default()}
fn lang(en:bool,ko:&str,eng:&str)->String{if en{eng}else{ko}.into()}
impl Dashboard{
    fn new(dir:PathBuf,port:u16,share:bool,readonly:bool,en:bool)->reqwest::Result<App>{
        let http=Client::builder().timeout(Duration::from_secs(15))
            .redirect(reqwest::redirect::Policy::none()).build()?;
        let hub=dir.with_file_name("hub");
        Ok(Arc::new(Self{dir,hub,port,share,readonly,en,http,refresh:Mutex::new(()),write:Mutex::new(()),cache:Default::default(),profiles:Default::default()}))
    }
}
fn app(state:App)->Router{Router::new().fallback(web::handle).with_state(state)}
#[tokio::main(worker_threads=2)]
async fn main()->std::result::Result<(),Box<dyn std::error::Error>>{
    let share=env::var("SHARE_MODE").as_deref()==Ok("1");
    let readonly=env::var("READONLY").as_deref()==Ok("1");
    let port=env::var("PORT").map_or(Ok(if share{4778}else{4777}),|p|p.parse::<u16>())?;
    let host=env::var("HOST").unwrap_or_else(|_|if share{"0.0.0.0"}else{"127.0.0.1"}.into());
    let exe=env::current_exe()?;
    let bin=exe.parent().unwrap();
    let dir=if bin.parent().is_some_and(|p|p.ends_with("dist/native-target")){
        bin.ancestors().nth(3).unwrap().join("ai-usage")
    }else{bin.with_file_name("ai-usage")};
    let en=web::english(&dir);
    let socket=tokio::net::TcpListener::bind((host.as_str(),port)).await?;
    let port=socket.local_addr()?.port();
    println!("AI usage dashboard: http://{host}:{port}");
    axum::serve(socket,app(Dashboard::new(dir,port,share,readonly,en)?)).await?;
    Ok(())
}
