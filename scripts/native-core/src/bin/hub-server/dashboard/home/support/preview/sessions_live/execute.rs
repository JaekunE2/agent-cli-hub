use super::*;
use tokio::sync::{mpsc,oneshot};
use tokio::time::{timeout,timeout_at,Instant as Clock};
mod monitor;
pub(in super::super) use monitor::Monitor;
type Ask=(V,oneshot::Sender<Result<V>>);
struct Now{key:String,value:V,tx:mpsc::Sender<Ask>}
static LIVE:LazyLock<Mutex<HashMap<String,Now>>>=LazyLock::new(Default::default);
pub(super) fn running(id:&str)->bool{LIVE.lock().map_or(true,|r|r.contains_key(id))}
pub(super) fn active(keys:&[String],v:&mut V){
    let Ok(runs)=LIVE.lock()else{return};
    v["active"]=V::Array(runs.values().filter(|r|keys.contains(&r.key)).map(|r|r.value.clone()).collect())
}
pub(in super::super) async fn observe(keys:&[String],b:&V)->Result<V>{
    let result=observe_live(keys,b).await;
    // The final poll can race the removal of LIVE or its reply channel.
    if !matches!(result,Err(MISSING))||b["autoObserve"]!=true||!b["action"].is_null(){return result}
    let id=text(&b["id"]).to_owned();
    let keys=keys.to_vec();
    tokio::task::spawn_blocking(move||{
        for key in keys{
            let list=read(&key)?;
            if rows(&list).iter().any(|r|r["id"]==id&&!rows(&r["devices"]).is_empty()){
                return Ok(json!({"ended":true}))
            }
        }
        Err(MISSING)
    }).await.map_err(|_|IO)?
}
async fn observe_live(keys:&[String],b:&V)->Result<V>{
    let tx=LIVE.lock().map_err(|_|IO)?.get(text(&b["id"])).filter(|r|keys.contains(&r.key))
        .map(|r|r.tx.clone()).ok_or(MISSING)?;
    let (reply,rx)=oneshot::channel();
    tx.try_send((b.clone(),reply)).map_err(|_|CONFLICT)?;
    timeout(Duration::from_secs(12),rx).await.map_err(|_|CONFLICT)?.map_err(|_|MISSING)?
}
pub(in super::super) async fn scenario(scope:scope::Scope,b:&V,mut recipe:V,_permit:Permit)->Result<V>{
    let id=reports::id()?;
    let mut p=Player::open(scope,&recipe).await?;
    if b["record"]==true{
        if let Err(e)=p.record().await{p.close().await;return Err(e)}
        recipe["videoId"]=json!(id);
    }
    let value=json!({"id":id,"entry":p.entry,"progress":{"device":"desktop","index":0,"total":rows(&recipe["actions"]).len()}});
    let (tx,rx)=mpsc::channel(2);
    if let Ok(mut runs)=LIVE.lock(){runs.insert(id.clone(),Now{key:p.key.clone(),value,tx});}
    let mut monitor=Monitor{id:id.clone(),rx,paused:b["pause"]==true,assisted:false,manual:vec![]};
    let result=p.check(&recipe,Some(&mut monitor)).await;
    recipe["assisted"]=json!(monitor.assisted);
    let res=result.and_then(|out|reports::save(&p.key,&id,&p.entry,&recipe,&out,
        if b["op"]=="replay"{&b["id"]}else{&V::Null}));
    let video=if res.is_ok(){p.finish(&id).await}else{Ok(false)};
    p.close().await;
    if let Ok(mut runs)=LIVE.lock(){runs.remove(&id);}
    let mut out=res?;out["video"]=json!(video?);Ok(out)
}
