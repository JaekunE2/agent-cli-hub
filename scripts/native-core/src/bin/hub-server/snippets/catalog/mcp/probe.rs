use super::*;
use std::sync::LazyLock;
use sha2::{Digest,Sha256};
mod verified;
mod reader;
pub(crate) use reader::Reader;
pub use verified::recent;
mod wire;
mod stdio;
mod confirm;
mod request;
use request::Request;
static ACTIVE:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(3);
type Entries=HashMap<(PathBuf,String),([u8;32],V,Option<Vec<String>>,bool)>;
static CHECKS:LazyLock<Mutex<Entries>>=LazyLock::new(Mutex::default);
fn stamp(v:&V)->[u8;32]{Sha256::digest(v.to_string().as_bytes()).into()}
pub fn previous(root:&Path,n:&str,cfg:&V)->Option<V>{
    let cache=CHECKS.lock().ok()?;
    let (hash,value,_,_)=cache.get(&(root.to_owned(),n.to_owned()))?;
    (*hash==stamp(cfg)).then(||value.clone())
}
pub fn clear(root:&Path,n:&str){
    if let Ok(mut c)=CHECKS.lock(){c.remove(&(root.to_owned(),n.to_owned()));}
}
pub async fn run(b:&V,port:u16)->R<V>{
    let permit=ACTIVE.try_acquire().map_err(|_|(Code::TOO_MANY_REQUESTS,"다른 연결을 검사 중입니다."))?;
    let n=name(b)?.to_owned();
    let key=n.clone();
    let input=b.clone();
    let (root,cfg,request)=tokio::task::spawn_blocking(move||{
        let root=vault()?;
        let (_,map)=object(root.join("mcp/servers.json"))?;
        let cfg=map.get(&key).cloned().ok_or(MISS)?;
        let request=request::prepare(&input,&root,&key,&cfg,port)?;
        Ok::<_,Fail>((root,cfg,request))
    }).await.map_err(|_|IO)??;
    let approved=b["confirmed"]==true&&!s(b,"proof").is_empty();
    let identity=match &request{Request::Process(p)=>Some(p.identity.clone()),_=>None};
    let ok=match request{
        Request::Preview(v)=>return Ok(v),
        Request::Process(plan)=>{
            let launch=cfg.clone();
            tokio::task::spawn_blocking(move||plan.run(&launch,permit)).await.map_err(|_|IO)?.is_some()
        }
        Request::Http(url)=>tokio::time::timeout(std::time::Duration::from_secs(10),wire::probe(url,&cfg))
            .await.is_ok_and(|v|v.is_some()),
    };
    tokio::task::spawn_blocking(move||{
        let _write=WRITE.lock().map_err(|_|IO)?;
        if root!=vault()? || object(root.join("mcp/servers.json"))?.1[&n]!=cfg{return Err(STALE)}
        let check=json!({"ok":ok,"at":crate::usage::millis()});
        let mut cache=CHECKS.lock().map_err(|_|IO)?;
        if cache.len()>=512{cache.clear()}
        cache.insert((root,n),(stamp(&cfg),check.clone(),identity,approved));
        Ok(json!({"ok":true,"check":check}))
    }).await.map_err(|_|IO)?
}
