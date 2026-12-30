use super::*;
mod legacy;
pub(super) mod team;
fn pending()->Result<Vec<V>>{
    let mut out=legacy::pending();
    let data=crate::history::policy::load("data/projects.json").ok_or(IO)?;
    let projects=if data.is_array(){data.as_ref()}else{&data["projects"]};
    for p in rows(projects){
        for t in rows(&p["tasks"]){
            if let Some(key)=t["lastRun"]["retryRequest"]["id"].as_str(){
                out.push(json!({"projectId":p["id"],"taskId":t["id"],"requestId":key}));
                continue
            }
            if t["reviewStatus"]=="reviewing"&&t["reviewRun"]["native"]==true&&t["reviewRun"]["id"].is_string(){
                out.push(json!({"projectId":p["id"],"taskId":t["id"],"reviewId":t["reviewRun"]["id"]}));
                continue
            }
            let stub=&t["nativeLaunch"];
            if stub["apiAttemptId"].is_string(){
                out.push(json!({"projectId":p["id"],"taskId":t["id"],"deliveryId":stub["apiAttemptId"]}));
                continue
            }
            if t["lastRun"]["apiChatId"].is_string()&&t["stage"]=="doing"&&t["lastRun"]["endedAt"].is_null(){
                out.push(json!({"id":t["lastRun"]["apiChatId"]}));
            }
            if text(&stub["runId"]).is_empty()||text(&stub["termId"]).is_empty(){continue}
            out.push(json!({"projectId":p["id"],"taskId":t["id"],"runId":stub["runId"],"termId":stub["termId"]}))
        }
    }
    Ok(out)
}
fn block(h:&Hub,c:&V)->Result<()>{
    let _lock=sessions::WRITE.write().map_err(|_|IO)?;
    let (f,mut data)=transaction::open()?;
    let (i,j)=record::find(&data,c)?;
    let t=&mut data["projects"][i]["tasks"][j];
    let pending=&t["nativeLaunch"];
    if pending["runId"]!=c["runId"]||pending["termId"]!=c["termId"]{return Err(STALE)}
    let mut notice=view::pick(pending,"agent source at");
    notice["message"]=json!("이전 실행 상태를 확인하지 못했습니다. 작업 터미널을 확인한 뒤 다시 시작하세요.");
    let stub=t.as_object_mut().ok_or(IO)?.remove("nativeLaunch").ok_or(STALE)?;
    t["unconfirmedLaunch"]=stub;
    t["launchBlock"]=notice;
    record::save(h,f,data,i)
}
// Only reconcile an existing reservation. Never start a second CLI during recovery.
pub(crate) async fn recover(h:&Hub){
    let Ok(Ok(list))=spawn_blocking(pending).await else{return};
    if list.is_empty(){return}
    let hub=h.clone();
    let Ok(list)=spawn_blocking(move||list.into_iter().filter(|c|{
        if c["reviewId"].is_string(){let _=review::interrupt(&hub,c);false}
        else if c["requestId"].is_string(){let _=auto::lost(&hub,c);false}
        else if c["deliveryId"].is_string(){let _=api::recover(&hub,c);false}
        else if let Some(id)=c["id"].as_str(){let _=settle::apply(&hub,id,true);false}
        else{true}
    }).collect::<Vec<_>>()).await else{return};
    if list.is_empty(){return}
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{return};
    let h=h.clone();
    let _=spawn_blocking(move||{
        for c in list{
            if c["basis"].is_string(){let _=legacy::retain(&h,&c,&terms);continue}
            let term=terms.iter().find(|v|v["id"]==c["termId"]&&v["projectTask"]["runId"]==c["runId"]&&
                v["projectTask"]["projectId"]==c["projectId"]&&v["projectTask"]["taskId"]==c["taskId"]);
            if let Some(v)=term.filter(|v|v["exited"].is_null()){
                if record::finish(&h,&c,v).is_ok(){continue}
            }
            let _=block(&h,&c);
        }
    }).await;
}
