use super::*;
mod target;
static ACTIVE:tokio::sync::Mutex<()>=tokio::sync::Mutex::const_new(());
fn uuid()->Result<String>{crate::schedule_write::new_uuid().map_err(|_|IO)}

pub(super) async fn run(h:Hub,b:V)->Result<V>{
    let _guard=ACTIVE.try_lock().map_err(|_|CONFLICT)?;
    let id=text(&b["id"]).to_owned();
    let (cfg,row)=task(move||{
        let cfg=config()?;
        let (_,db)=load()?;
        let row=&db["items"][locate(&db,&id)?];
        if !matches!(text(&row["status"]),"open"|"blocked"){return Err(CONFLICT)}
        Ok((cfg,row.clone()))
    }).await?;
    let t=target::resolve(&h,&b,&cfg,&row).await?;
    let target=format!("t:{}",text(&t["id"]));
    let mut send=json!({"id":t["id"],"expectedStartedAt":t["startedAt"],"text":record::render(&row),
        "submit":true,"waitForReady":true,"queueIfBusy":t["agent"]=="codex","deliveryId":uuid()?});
    if t["sessionId"].is_string(){send["expectedSessionId"]=t["sessionId"].clone()}
    let claim=json!({"by":target,"status":"doing","note":"에이전트에 전송 요청"});
    let current=change(h.clone(),row.clone(),claim).await?;
    let (status,Json(out))=crate::chat::run(h.clone(),"send",send,false).await;
    if status.is_success()&&out["ok"]!=false&&out["delivery"]!="unconfirmed"{
        return Ok(json!({"ok":true,"item":current,"target":target,"sent":true,"queued":out["queued"]==true}))
    }
    if out["delivery"]=="not-sent"{
        let revert=json!({"by":"hub","status":row["status"],"note":"전송하지 못했습니다. 세션을 확인하세요."});
        let item=change(h,current,revert).await?;
        return Ok(json!({"ok":true,"item":item,"target":target,"sent":false}))
    }
    Err((Code::CONFLICT,"접수 여부가 확인되지 않았습니다. 재전송 전에 세션을 확인하세요."))
}

async fn change(h:Hub,expected:V,b:V)->Result<V>{
    task(move||{
        let _lock=WRITE.lock().map_err(|_|IO)?;
        let (f,mut db)=load()?;
        let i=locate(&db,text(&expected["id"]))?;
        let row=&mut db["items"][i];
        if *row!=expected{return Err(CONFLICT)}
        let result=record::update(row,&b)?;
        save(&h,&f,&db)?;
        Ok(result)
    }).await
}
