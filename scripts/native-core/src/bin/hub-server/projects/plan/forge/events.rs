use super::*;
use std::time::{Duration,Instant};
mod source;
pub(crate) use source::forge_scope;
type Entries=Option<Vec<String>>;
static CACHE:LazyLock<Mutex<HashMap<String,Feed>>>=LazyLock::new(Default::default);
struct Feed{at:Instant,last:Fetch<Entries>}
const UNAVAILABLE:&str="원격 저장소의 이벤트를 읽지 못했습니다.";
pub(crate) fn forge_events(s:&V,initial:bool)->Fetch<Entries>{
    let key=text(&s["eventBoard"]).to_owned();
    let trigger=s["trigger"].clone();
    if key.len()!=64||!key.bytes().all(|b|b.is_ascii_hexdigit()){return Err(CHANGED)}
    if initial&&s["state"]!="active"{return Ok(None)}
    let mut cache=CACHE.lock().map_err(|_|UNAVAILABLE)?;
    if let Some(entry)=cache.get(&key){
        if entry.at.elapsed()<Duration::from_secs(60)&&(!initial||matches!(entry.last,Ok(None))){
            return entry.last.clone()
        }
    }
    if cache.len()>=512{cache.retain(|_,v|v.at.elapsed()<Duration::from_secs(120));}
    if cache.len()>=512&&!cache.contains_key(&key){return Err(UNAVAILABLE)}
    let at=Instant::now();
    cache.insert(key.clone(),Feed{at,last:Ok(None)});
    drop(cache);
    tokio::spawn(async move{
        let data=read(&trigger,&key).await;
        if let Ok(mut map)=CACHE.lock(){
            if let Some(entry)=map.get_mut(&key).filter(|row|row.at==at){entry.last=data}
        }
    });
    Ok(None)
}
async fn read(t:&V,key:&str)->Fetch<Entries>{
    static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(3);
    let _guard=LIMIT.acquire().await.map_err(|_|UNAVAILABLE)?;
    let trigger=t.clone();
    let (scope,site)=spawn_blocking(move||source::resolve(&trigger)).await.map_err(|_|UNAVAILABLE)??;
    if scope!=key{return Err(CHANGED)}
    let items=lookup::recent(&site,t["event"]=="issues").await?;
    Ok(Some(items))
}
#[test]
fn no_unscoped_fetch(){
    assert!(forge_events(&json!({"trigger":{"event":"issues"}}),false).is_err());
    let v=json!({"trigger":{"event":"issues"},"eventBoard":"a".repeat(64),"state":"paused"});
    assert_eq!(forge_events(&v,true).unwrap(),None)
}
