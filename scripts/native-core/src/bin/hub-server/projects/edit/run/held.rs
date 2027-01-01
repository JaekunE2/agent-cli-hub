use super::*;
mod capacity;
mod resume;
pub(super) use resume::available;
type Answer=std::result::Result<&'static str,Reply>;

pub(in crate::projects) async fn submit(h:Hub,b:V)->Answer{
    let key=crate::schedule::storage::digest(text(&b["projectId"]).as_bytes());
    let _lock=LOCKS[usize::from_str_radix(&key[..2],16).unwrap()%64].lock().await;
    spawn_blocking(move||apply(&h,b)).await.map_err(|_|unknown())?
}
pub(crate) fn direct(h:&Hub,b:V)->Result<()>{
    let key=crate::schedule::storage::digest(text(&b["projectId"]).as_bytes());
    let _lock=LOCKS[usize::from_str_radix(&key[..2],16).unwrap()%64].blocking_lock();
    apply(h,b).map(|_|()).map_err(|(code,_)|(code,"프로젝트 작업 또는 대기 답변이 변경됐습니다. 작업 카드를 확인하세요."))
}
fn apply(h:&Hub,mut b:V)->Answer{
    let _guard=sessions::WRITE.write().map_err(|_|deny(IO))?;
    let (file,mut data)=transaction::open().map_err(deny)?;
    let (i,j)=record::find(&data,&b).map_err(deny)?;
    let link=&data["links"][text(&b["projectId"])];
    let sid=text(&b["sessionId"]);
    if sid.is_empty()||link["tasks"][sid]!=b["taskId"]||!rows(&link["ids"]).contains(&b["sessionId"])||
        rows(&data["hidden"]).contains(&b["sessionId"]){return Err(deny(STALE))}
    let p=&mut data["projects"][i];
    let t=&p["tasks"][j];
    if t["lastRun"]["apiChatId"]!=b["sessionId"]||t["lastSessionId"]!=b["sessionId"]{return Err(deny(STALE))}
    let active=capacity::active(p,t)||b["direct"]["action"]=="answer"&&
        t["lastRun"]["apiState"]=="started"&&capacity::running(p,t);
    let free=active&&capacity::free(p,t);
    b["active"]=json!(active);
    b["scope"]=json!(capacity::scope(p,t));
    if text(&b["deliveryId"]).starts_with("live-"){
        b["scope"]=json!([b["scope"],p["id"],t["id"],t["worktreePath"],t["lastRun"]["startedAt"]]);
    }
    let old=t["lastRun"]["pendingDelivery"].clone();
    if b["mode"]=="release"&&(!free||old!=b["deliveryId"]){return Err(deny(STALE))}
    let direct=b["direct"].is_object();
    if old.is_string()&&old!=b["deliveryId"]&&(direct||text(&old).starts_with("live-")){return Err(deny(STALE))}
    let free=free&&(!direct||old.is_null());
    let (state,fresh)=crate::structured::held::submit(h,b.clone(),free).map_err(deny)?;
    let t=&mut p["tasks"][j];
    if !fresh||!active&&state!="skipped"||old==b["deliveryId"]&&state=="queued"||state=="skipped"&&old!=b["deliveryId"]{return Ok(state)}
    let r=&mut t["lastRun"];
    r["pendingDelivery"]=if state=="queued"{b["deliveryId"].clone()}else{V::Null};
    if state=="queued"&&direct{
        r["apiState"]=json!("waiting");
        t["reviewStatus"]=json!("awaiting-input");
    }else if state=="accepted"{
        r["apiState"]=json!("started");
        t["reviewStatus"]=json!("");
        t["reviewNote"]=json!("");
    }
    append(t,match state{"accepted"=>"writing","queued"=>"reply-queued",_=>"awaiting-input"},false);
    record::api_attempt(&mut data,i,j).map_err(deny)?;
    record::save(h,file,data,i).map_err(|_|unknown())?;
    Ok(state)
}
