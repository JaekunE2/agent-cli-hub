use super::*;
const CONFIRM:&str="이전 수정 요청의 접수 여부를 대화에서 확인하세요.";
fn pause(t:&mut V,reason:&str){
    let old=text(&t["reviewNote"]).chars().take(5800).collect::<String>();
    t["reviewPaused"]=json!(true);
    t["reviewStatus"]=json!("error");
    append(t,"paused",false);
    t["reviewNote"]=json!(format!("{reason}\n\n{old}"));
}
pub(super) fn blocked(h:&Hub,f:sessions::disk::File,mut data:V,i:usize,j:usize)->Output{
    let _guard=sessions::WRITE.write().map_err(|_|deny(IO))?;
    pause(&mut data["projects"][i]["tasks"][j],"수정 요청을 보낼 기존 대화와 검토 내용을 확인하세요.");
    let p=data["projects"][i].clone();
    record::save(h,f,data,i).map_err(deny)?;
    drop(_guard);
    trigger(h.clone(),&p);
    Err(deny(STALE))
}
pub(in crate::projects::edit::run) fn lost(h:&Hub,b:&V)->Result<()>{finish(h,b,"uncertain")}
pub(super) fn finish(h:&Hub,b:&V,state:&str)->Result<()>{
    let _guard=sessions::WRITE.write().map_err(|_|IO)?;
    let (f,mut data)=transaction::open()?;
    let (i,j)=record::find(&data,b)?;
    let t=&mut data["projects"][i]["tasks"][j];
    if t["lastRun"]["retryRequest"]["id"]!=b["requestId"]||!b["requestId"].is_string(){return Err(STALE)}
    let prev=t["lastRun"].as_object_mut().ok_or(STALE)?.remove("retryRequest").ok_or(STALE)?;
    if t["stage"]=="doing"&&t["reviewStatus"]=="rejected"{
        match state{
            "accepted"|"queued"=>t["lastRun"]["dispatchAt"]=json!(now()),
            "uncertain"=>pause(t,CONFIRM),
            _=>{
                t["retryCount"]=json!(t["retryCount"].as_u64().unwrap_or(0).saturating_sub(1));
                if prev["endedAt"].is_number(){t["lastRun"]["endedAt"]=prev["endedAt"].clone()}
                pause(t,"수정 지시를 전달하지 못했습니다. 실행 연결을 확인하세요.");
            }
        }
    }
    let p=data["projects"][i].clone();
    record::save(h,f,data,i)?;
    drop(_guard);
    if state!="uncertain"&&state!="accepted"&&state!="queued"{trigger(h.clone(),&p)}
    Ok(())
}
