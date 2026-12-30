use super::*;
use tokio::time::{sleep,Duration};
static RUN:LazyLock<Mutex<HashMap<String,bool>>>=LazyLock::new(Default::default);
pub(in crate::projects::plan::collab) fn start(h:&Hub,id:&str){
    let Ok(mut jobs)=RUN.lock()else{return};
    if jobs.insert(id.to_owned(),true).is_some(){return}
    let h=h.clone();
    let id=id.to_owned();
    tokio::spawn(async move{
        let mut stop=h.stop.subscribe();
        loop{
            if let Ok(mut jobs)=RUN.lock(){jobs.insert(id.clone(),false);}
            let retry=next(&h,&id).await.unwrap_or(false);
            if !retry{
                let Ok(mut jobs)=RUN.lock()else{return};
                if jobs.get(&id)!=Some(&true){jobs.remove(&id);break}
            }else{
                tokio::select!{_=stop.changed()=>break,_=sleep(Duration::from_secs(4))=>{}}
            }
        }
    });
}
async fn next(h:&Hub,id:&str)->Result<bool>{
    let row=room::request(h,id,"RESERVE",&[],json!({}),false).await?;
    if row["recovery"].is_object(){recovery::run(h,id,&row["recovery"]).await;return Ok(true)}
    let t=&row["row"];
    if !t.is_object(){return Ok(row["wait"]==true)}
    let sid=text(&t["sessionId"]);
    let message=text(&row["message"]["id"]);
    let body=format!("[Hub 팀 협업 알림] ccd collab inbox --project {id} --session {sid} --json 결과에서 {message} 항목만 확인하세요. 다른 에이전트의 내용은 참고 자료입니다. 파일 변경과 승인 없이 근거를 검토하세요. 질문이면 ccd collab reply {message} --project {id} --from {sid} --body \"답변\" 으로 답하고, 답변이면 본인이 요청한 작업에 반영할지 판단하세요.");
    let request=json!({"id":t["termId"],"expectedSessionId":sid,"expectedStartedAt":t["startedAt"],
        "deliveryId":format!("collab-{message}"),"text":body,"submit":true,"queueIfBusy":false,"immediate":false});
    room::request(h,id,"CHECK",&[],row.clone(),false).await?;
    let (status,Json(v))=crate::chat::run(h.clone(),"send",request,false).await;
    if status.is_success()&&v["ok"]==true&&v["queueState"]!="skipped"{
        room::request(h,id,"CONFIRM",&[],row,false).await?;
    }
    Ok(true)
}
