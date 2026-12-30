use super::*;
use crate::history::{catalog,files::{self,Source}};
use std::{fs,sync::LazyLock,path::{Path,PathBuf}};
mod stage;
mod indexes;
mod plan;
const BUSY:Fail=(Code::CONFLICT,"실행 중이거나 변경된 대화입니다. 원본을 다시 확인하세요.");
const PROJECTS:&str="data/projects.json";
static BUSY_IDS:LazyLock<Mutex<HashSet<String>>>=LazyLock::new(Default::default);
pub(crate) struct Claim(String);
impl Drop for Claim{
    fn drop(&mut self){if let Ok(mut ids)=BUSY_IDS.lock(){ids.remove(&self.0);}}
}
pub(crate) fn claim(id:&str)->Option<Claim>{
    BUSY_IDS.lock().ok()?.insert(id.into()).then(||Claim(id.into()))
}
async fn idle(h:&Hub,id:&str)->Result<()>{
    let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|BUSY)?;
    if archive::active(&terms,id){return Err(BUSY)}
    Ok(())
}
async fn erase(h:Hub,b:V)->Result<V>{
    let id=text(&b["id"]);
    if !files::valid(id)&&!crate::structured::valid_id(id){return Err(INVALID)}
    let guard=claim(id).ok_or(BUSY)?;
    idle(&h,id).await?;
    let key=id.to_owned();
    let plan=tokio::task::spawn_blocking(move||plan::prepare(&key)).await.map_err(|_|IO)??;
    let Some(plan)=plan else{return Ok(json!({"ok":true,"deletedCli":false}))};
    idle(&h,id).await?;
    let reply=tokio::task::spawn_blocking(move||{
        let _guard=guard;
        plan.finish()
    }).await.map_err(|_|IO)??;
    crate::events::publish(&h.bus,"overview",&json!({}));
    crate::events::publish(&h.bus,"recent",&json!({}));
    Ok(reply)
}
pub async fn post(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !local(&headers){return routes::error(DENIED)}
    match tokio::spawn(erase(h,b)).await{
        Ok(Ok(v))=>(Code::OK,Json(v)),
        Ok(Err(e))=>routes::error(e),
        _=>routes::error(IO),
    }
}
