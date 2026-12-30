use super::*;
use crate::sessions::hooks::feed::{Feed,watch};
pub(super) fn connect(m:&Value)->Option<Feed>{
    let path=m["path"].as_str()?;
    if path.len()>8192||path.contains('#')||!matches!(m["role"].as_str(),Some("readonly"|"full")){return None}
    let uri=path.parse::<Uri>().ok()?;
    let Query(q)=Query::try_from_uri(&uri).ok()?;
    watch(&q,uri.path()=="/ws/tool-activity",true)
}
pub(super) async fn run(mut feed:Feed,id:String,key:Arc<AtomicUsize>,out:mpsc::Sender<Event>){
    while let Some(data)=feed.next().await{
        let msg=json!({"type":"ws_msg","sockId":id,"binary":false,"data":data});
        if out.send((id.clone(),key.clone(),msg)).await.is_err(){return}
    }
    let _=out.send((id.clone(),key,close(&id,1013))).await;
}

