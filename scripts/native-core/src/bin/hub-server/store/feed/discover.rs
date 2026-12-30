use super::*;
use std::{sync::LazyLock,time::Instant};
use tokio::sync::Mutex;
type Cached=HashMap<String,(Instant,V)>;
static FEEDS:LazyLock<Mutex<Cached>>=LazyLock::new(||Mutex::new(HashMap::new()));
async fn lookup(key:&str)->Option<V>{
    let feeds=FEEDS.lock().await;
    let (at,data)=feeds.get(key)?;
    (at.elapsed()<Duration::from_secs(300)).then(||data.clone())
}
async fn put(key:&str,data:V)->V{
    let mut feeds=FEEDS.lock().await;
    if feeds.len()>=64{feeds.clear()}
    feeds.insert(key.into(),(Instant::now(),data.clone()));
    data
}
pub async fn shared()->Option<V>{
    let url=crate::relay::config::endpoint(&std::env::var("CCD_APP_CATALOG_URL").ok()?)?;
    if url.is_empty(){return None}
    if let Some(data)=lookup(&url).await{return Some(data)}
    let result=tokio::time::timeout(Duration::from_secs(3),fetch(&url,256*1024)).await.ok()??;
    if !result["apps"].is_array(){return None}
    Some(put(&url,result).await)
}
async fn discover(name:&str)->Option<V>{
    let mut out=vec![];
    for n in 1..=100{
        let url=format!("https://api.github.com/users/{name}/repos?type=owner&per_page=100&page={n}");
        let (repos,next)=request(&url,4*1024*1024).await?;
        for repo in repos.as_array()?{
            if repo["private"]!=false||repo["archived"]==true
                ||!rows(&repo["topics"]).iter().any(|t|t=="agent-cli-hub-app"){continue}
            let Some(full)=registry::repo(text(&repo["full_name"]))else{continue};
            if full.split('/').next()==Some(name){
                out.push(json!({"repo":full,"name":repo["name"],"description":repo["description"]}))
            }
        }
        if !next{return Some(V::Array(out))}
    }
    None
}
pub async fn owner(raw:&str)->Option<V>{
    if raw.len()>39||!raw.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'){return None}
    let normalized=registry::source(raw)?;
    let key=normalized["owner"].as_str()?;
    if let Some(v)=lookup(key).await{return Some(v)}
    let data=tokio::time::timeout(Duration::from_secs(15),discover(key)).await.ok()??;
    Some(put(key,data).await)
}
